import { mutation, internalMutation, type MutationCtx } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import { gameLog } from "../lib/logger";
import {
  calculateVotingEligibility,
  haveAllEligiblePlayersVoted,
  isValidVotableImage,
} from "../lib/gameLogic";
import {
  getGremlinPersona,
  selectGremlinVoteImageId,
  type GremlinVoteCandidate,
} from "../lib/gremlins";
import { computeEarlyTransitionDelayMs } from "./phases";

const log = gameLog.voting;

async function castMissingGremlinVotesForRound(
  ctx: MutationCtx,
  roundId: Id<"rounds">
): Promise<number> {
  const round = await ctx.db.get(roundId);
  if (!round || round.status !== "voting") {
    return 0;
  }

  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", round.roomId))
    .collect();

  const connectedBots = roomPlayers.filter(
    (p) => p.status === "connected" && p.isBot === true
  );
  if (connectedBots.length === 0) {
    return 0;
  }

  const prompts = await ctx.db
    .query("prompts")
    .withIndex("by_round", (q) => q.eq("roundId", roundId))
    .collect();

  const validCandidates: Array<GremlinVoteCandidate<Id<"generatedImages">>> = [];

  for (const prompt of prompts) {
    const imgs = await ctx.db
      .query("generatedImages")
      .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
      .collect();
    for (const img of imgs) {
      if (!isValidVotableImage(img)) {
        continue;
      }
      validCandidates.push({
        imageId: img._id,
        authorPlayerId: prompt.playerId,
        promptText: prompt.text,
      });
    }
  }

  if (validCandidates.length === 0) {
    return 0;
  }

  let votesCast = 0;
  for (const bot of connectedBots) {
    const existingVote = await ctx.db
      .query("votes")
      .withIndex("by_round_and_voter", (q) =>
        q.eq("roundId", roundId).eq("voterId", bot._id)
      )
      .unique();

    if (existingVote) {
      continue;
    }

    const persona = getGremlinPersona(bot.botPersona);
    const chosenImageId = selectGremlinVoteImageId({
      botPlayerId: bot._id,
      personaId: persona.id,
      roundSeed: `${round._id}:${round.roundNumber}`,
      candidates: validCandidates,
    });

    if (!chosenImageId) {
      continue;
    }

    await ctx.db.insert("votes", {
      roundId,
      voterId: bot._id,
      imageId: chosenImageId,
      submittedAt: Date.now(),
    });
    votesCast += 1;
    log.info("bot_vote_created", {
      roundId,
      botPlayerId: bot._id,
      imageId: chosenImageId,
      persona: persona.id,
    });
  }

  return votesCast;
}

export const castGremlinVotes = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await castMissingGremlinVotesForRound(ctx, args.roundId);
    await ctx.scheduler.runAfter(0, internal.game.checkAllPlayersVoted, {
      roundId: args.roundId,
    });
    return null;
  },
});

export const submitVote = mutation({
  args: {
    roomId: v.id("rooms"),
    imageId: v.id("generatedImages"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.info("vote_started", { roomId: args.roomId, imageId: args.imageId });

    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Not authenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw new ConvexError("User not found");
    }

    const player = await ctx.db
      .query("players")
      .withIndex("by_room_and_user", (q) =>
        q.eq("roomId", args.roomId).eq("userId", user._id)
      )
      .unique();
    if (!player) {
      throw new ConvexError("Player not in room");
    }

    const room = await ctx.db.get(args.roomId);
    if (!room || !room.currentRound) {
      throw new ConvexError("No active round");
    }
    const currentRoundNumber = room.currentRound;

    const round = await ctx.db
      .query("rounds")
      .withIndex("by_room_and_number", (q) =>
        q.eq("roomId", args.roomId).eq("roundNumber", currentRoundNumber)
      )
      .order("desc")
      .first();

    if (!round || round.status !== "voting") {
      throw new ConvexError(`Not in voting phase (current phase: ${round?.status || "unknown"})`);
    }

    const image = await ctx.db.get(args.imageId);
    if (!image) {
      throw new ConvexError("Image not found");
    }

    const prompt = await ctx.db.get(image.promptId);
    if (!prompt || prompt.roundId !== round._id) {
      throw new ConvexError("Invalid image for this round");
    }

    if (prompt.playerId === player._id) {
      throw new ConvexError("Cannot vote for your own image");
    }

    if (!isValidVotableImage(image)) {
      throw new ConvexError("That image failed to generate — pick another.");
    }

    log.debug("vote_validated", { playerId: player._id, imageId: args.imageId });

    const existingVote = await ctx.db
      .query("votes")
      .withIndex("by_round_and_voter", (q) =>
        q.eq("roundId", round._id).eq("voterId", player._id)
      )
      .unique();

    if (existingVote) {
      await ctx.db.patch(existingVote._id, {
        imageId: args.imageId,
        submittedAt: Date.now(),
      });
      log.info("vote_updated", { voteId: existingVote._id, playerId: player._id });
    } else {
      const voteId = await ctx.db.insert("votes", {
        roundId: round._id,
        voterId: player._id,
        imageId: args.imageId,
        submittedAt: Date.now(),
      });
      log.info("vote_created", { voteId, playerId: player._id });
    }

    await castMissingGremlinVotesForRound(ctx, round._id);

    await ctx.scheduler.runAfter(0, internal.game.checkAllPlayersVoted, {
      roundId: round._id,
    });

    log.info("vote_complete", { playerId: player._id });
    return null;
  },
});

export const checkAllPlayersVoted = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.debug("checking_votes", { roundId: args.roundId });

    const round = await ctx.db.get(args.roundId);
    if (!round || round.status !== "voting") {
      log.debug("not_in_voting_phase", { roundId: args.roundId, status: round?.status });
      return null;
    }

    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", round.roomId))
      .collect();

    const connectedPlayers = roomPlayers.filter((p) => p.status === "connected");

    if (connectedPlayers.length === 0) {
      log.warn("no_connected_players", { roundId: args.roundId });
      return null;
    }

    const prompts = await ctx.db
      .query("prompts")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    const images = await Promise.all(
      prompts.map(async (prompt) => {
        const imgs = await ctx.db
          .query("generatedImages")
          .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
          .collect();
        return { prompt, images: imgs };
      })
    );

    const totalImages = images.reduce((sum, item) => sum + item.images.length, 0);
    if (totalImages === 0) {
      log.warn("no_images_to_vote", { roundId: args.roundId });
      return null;
    }

    const votablePrompts = images
      .filter((item) => item.images.some(isValidVotableImage))
      .map((item) => item.prompt);

    const submittedVotes = await ctx.db
      .query("votes")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    const eligibility =
      votablePrompts.length > 0
        ? calculateVotingEligibility(connectedPlayers, votablePrompts)
        : [];
    const eligibleVoters = eligibility.filter((e) => e.isEligible).length;
    const shouldAdvance =
      votablePrompts.length === 0 ||
      eligibleVoters === 0 ||
      haveAllEligiblePlayersVoted(eligibility, submittedVotes);

    log.debug("vote_status", {
      roundId: args.roundId,
      totalImages,
      votablePromptCount: votablePrompts.length,
      eligibleVoters,
      votesSubmitted: submittedVotes.length,
      shouldAdvance,
    });

    if (shouldAdvance) {
      log.info("all_players_voted", {
        roundId: args.roundId,
        eligibleVoters,
      });

      const now = Date.now();
      const delayMs = computeEarlyTransitionDelayMs(
        round.status,
        round.phaseEndTime,
        now
      );

      if (round.scheduledTransitionId) {
        const existingJob = await ctx.db.system.get(round.scheduledTransitionId);
        if (existingJob) {
          if (existingJob.state.kind === "inProgress") {
            return null;
          }
          if (
            existingJob.state.kind === "pending" &&
            existingJob.scheduledTime <= now + delayMs + 50
          ) {
            return null;
          }
          if (existingJob.state.kind === "pending") {
            try {
              await ctx.scheduler.cancel(round.scheduledTransitionId);
              log.debug("cancelled_scheduled_transition", {
                roundId: args.roundId,
              });
            } catch (error) {
              log.warn("could_not_cancel_transition", {
                roundId: args.roundId,
                error,
              });
            }
          }
        }
      }

      const earlyTransitionJobId = await ctx.scheduler.runAfter(
        delayMs,
        internal.game.transitionPhase,
        {
          roundId: args.roundId,
          expectedStatus: "voting",
        }
      );

      await ctx.db.patch(args.roundId, {
        scheduledTransitionId: earlyTransitionJobId,
      });

      log.info("early_transition_scheduled", {
        roundId: args.roundId,
        delayMs,
      });
    }

    return null;
  },
});
