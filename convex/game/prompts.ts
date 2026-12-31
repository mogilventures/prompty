import { mutation, internalMutation } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  generateGremlinPrompt,
  getGremlinPersona,
} from "../lib/gremlins";
import { comedyLensValidator } from "../lib/comedyLens";
import { gameLog } from "../lib/logger";
import {
  computeEarlyTransitionDelayMs,
  getPromptPhaseDurationMs,
} from "./phases";
import {
  assertModeratedPrompt,
  assertModeratedPromptPair,
  isRoomWorkSafe,
} from "../lib/moderation";

const log = gameLog.prompts;

export const submitPrompt = mutation({
  args: {
    roomId: v.id("rooms"),
    prompt: v.string(),
    lens: v.optional(comedyLensValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.info("submission_started", { roomId: args.roomId });

    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const trimmedPrompt = args.prompt.trim();

    if (trimmedPrompt.length < 3) {
      throw new ConvexError("Prompt must be at least 3 characters long");
    }
    if (trimmedPrompt.length > 200) {
      throw new ConvexError("Prompt must be less than 200 characters");
    }

    const promptToUse = trimmedPrompt;

    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("User not found");

    const room = await ctx.db.get(args.roomId);
    if (!room || !room.currentRound) {
      throw new ConvexError("No active round");
    }

    const workSafeStrict = isRoomWorkSafe(room.settings);

    assertModeratedPrompt(promptToUse, {
      workSafeStrict,
    });

    const currentRoundNumber = room.currentRound;

    const round = await ctx.db
      .query("rounds")
      .withIndex("by_room_and_number", (q) =>
        q.eq("roomId", args.roomId).eq("roundNumber", currentRoundNumber)
      )
      .order("desc")
      .first();

    if (!round || round.status !== "prompt") {
      throw new ConvexError("Not in prompt phase");
    }

    const questionCard = await ctx.db.get(round.questionCardId);
    const questionText = round.customPromptText ?? questionCard?.text ?? "";
    assertModeratedPromptPair(questionText, promptToUse, {
      workSafeStrict,
    });

    const player = await ctx.db
      .query("players")
      .withIndex("by_room_and_user", (q) =>
        q.eq("roomId", args.roomId).eq("userId", user._id)
      )
      .unique();

    if (!player) throw new ConvexError("Player not in room");

    const now = Date.now();
    const existing = await ctx.db
      .query("prompts")
      .withIndex("by_round_and_player", (q) =>
        q.eq("roundId", round._id).eq("playerId", player._id)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        text: promptToUse,
        lens: args.lens,
        submittedAt: now,
      });
      log.info("prompt_updated", { promptId: existing._id, playerId: player._id });
    } else {
      const newPromptId = await ctx.db.insert("prompts", {
        roundId: round._id,
        playerId: player._id,
        text: promptToUse,
        lens: args.lens,
        submittedAt: now,
      });
      log.info("prompt_created", { promptId: newPromptId, playerId: player._id });
    }

    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const connectedBots = roomPlayers.filter(
      (p) => p.status === "connected" && p.isBot === true
    );
    if (connectedBots.length > 0) {
      const botQuestionText =
        round.customPromptText !== undefined
          ? ""
          : (questionCard?.text ?? "AI Image Party");

      for (const bot of connectedBots) {
        const existingBotPrompt = await ctx.db
          .query("prompts")
          .withIndex("by_round_and_player", (q) =>
            q.eq("roundId", round._id).eq("playerId", bot._id)
          )
          .unique();

        if (!existingBotPrompt) {
          const persona = getGremlinPersona(bot.botPersona);
          const botPromptText = generateGremlinPrompt(
            persona.id,
            botQuestionText,
            `${round.roundNumber}:${bot._id}`
          );
          await ctx.db.insert("prompts", {
            roundId: round._id,
            playerId: bot._id,
            text: botPromptText,
            submittedAt: Date.now(),
          });
          log.info("bot_prompt_created", {
            roundId: round._id,
            botPlayerId: bot._id,
            persona: persona.id,
          });
        }
      }
    }

    await ctx.scheduler.runAfter(0, internal.game.checkAllPlayersSubmitted, {
      roundId: round._id,
    });

    log.info("submission_complete", { roomId: args.roomId, playerId: player._id });
    return null;
  },
});

export const checkAllPlayersSubmitted = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.debug("checking_submissions", { roundId: args.roundId });

    const round = await ctx.db.get(args.roundId);
    if (!round || round.status !== "prompt") {
      log.debug("not_in_prompt_phase", { roundId: args.roundId, status: round?.status });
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

    const submittedPrompts = await ctx.db
      .query("prompts")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    const submittedPlayerIds = new Set(submittedPrompts.map((prompt) => prompt.playerId));

    const allPlayersSubmitted = connectedPlayers.every((player) =>
      submittedPlayerIds.has(player._id)
    );

    log.debug("submission_status", {
      roundId: args.roundId,
      connectedPlayers: connectedPlayers.length,
      submittedPrompts: submittedPrompts.length,
      allSubmitted: allPlayersSubmitted,
    });

    if (allPlayersSubmitted) {
      log.info("all_players_submitted", {
        roundId: args.roundId,
        playerCount: connectedPlayers.length,
      });

      const now = Date.now();
      const roomForTiming = await ctx.db.get(round.roomId);
      const promptDurationMs = getPromptPhaseDurationMs(
        roomForTiming?.settings.timePerRound
      );
      const delayMs = computeEarlyTransitionDelayMs(
        round.status,
        round.phaseEndTime,
        now,
        promptDurationMs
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
          expectedStatus: "prompt",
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
