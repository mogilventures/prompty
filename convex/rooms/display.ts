import { mutation, query } from "../_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { getPhaseDuration, getPromptPhaseDurationMs } from "../game/phases";
import { calculateVotingEligibility, countVotesPerImage, sortByImageId } from "../lib/gameLogic";
import { roastLineValidator } from "../lib/roast";
import { createDisplayToken } from "./helpers";

export const ensureDisplayToken = mutation({
  args: { roomId: v.id("rooms") },
  returns: v.string(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new Error("Room not found");
    if (room.hostId !== userId) {
      throw new Error("Only the host can open the big screen");
    }

    if (room.displayToken) return room.displayToken;

    const displayToken = createDisplayToken();
    await ctx.db.patch(args.roomId, { displayToken });
    return displayToken;
  },
});

export const getDisplayRoomState = query({
  args: { code: v.string(), token: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      code: v.string(),
      name: v.string(),
      status: v.union(
        v.literal("waiting"),
        v.literal("starting"),
        v.literal("playing"),
        v.literal("finished")
      ),
      joinPath: v.string(),
      currentRound: v.optional(v.float64()),
      totalRounds: v.float64(),
      enableVoiceHost: v.boolean(),
      players: v.array(
        v.object({
          _id: v.id("players"),
          displayName: v.string(),
          score: v.float64(),
          connected: v.boolean(),
          hasSubmitted: v.boolean(),
        })
      ),
      round: v.union(
        v.null(),
        v.object({
          status: v.string(),
          phaseEndTime: v.optional(v.float64()),
          phaseDurationMs: v.float64(),
          question: v.string(),
          submittedCount: v.float64(),
          generationExpectedCount: v.float64(),
          generationCompletedCount: v.float64(),
          votedCount: v.float64(),
          voterCount: v.float64(),
          images: v.array(
            v.object({
              _id: v.id("generatedImages"),
              imageUrl: v.string(),
              promptText: v.string(),
              authorName: v.optional(v.string()),
              voteCount: v.optional(v.float64()),
              isWinner: v.optional(v.boolean()),
            })
          ),
          roastLines: v.optional(v.array(roastLineValidator)),
        })
      ),
    })
  ),
  handler: async (ctx, args) => {
    const code = args.code.trim().toUpperCase();
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    if (!room?.displayToken || room.displayToken !== args.token) return null;

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    const players = allPlayers.filter(
      (player) =>
        player.status !== "kicked" &&
        !(player.isBot === true && player.status === "disconnected")
    );

    const currentRound = room.currentRound;
    const roundDoc =
      currentRound && (room.status === "playing" || room.status === "finished")
        ? await ctx.db
            .query("rounds")
            .withIndex("by_room_and_number", (q) =>
              q.eq("roomId", room._id).eq("roundNumber", currentRound)
            )
            .order("desc")
            .first()
        : null;

    const prompts = roundDoc
      ? await ctx.db
          .query("prompts")
          .withIndex("by_round", (q) => q.eq("roundId", roundDoc._id))
          .collect()
      : [];
    const votes = roundDoc
      ? await ctx.db
          .query("votes")
          .withIndex("by_round", (q) => q.eq("roundId", roundDoc._id))
          .collect()
      : [];

    const namedPlayers = await Promise.all(
      allPlayers.map(async (player) => {
        const user = await ctx.db.get(player.userId);
        return [player._id, user?.displayName ?? user?.username ?? "Guest"] as const;
      })
    );
    const nameById = new Map(namedPlayers);
    const submitterIds = new Set(prompts.map((prompt) => prompt.playerId));

    let round = null;
    if (roundDoc) {
      const revealed = roundDoc.status === "results" || roundDoc.status === "complete";
      const voteCounts = countVotesPerImage(votes);
      const maxVotes = Math.max(...voteCounts.values(), 0);

      const images =
        revealed || roundDoc.status === "voting"
          ? await Promise.all(
              prompts.map(async (prompt) => {
                const generated = await ctx.db
                  .query("generatedImages")
                  .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
                  .collect();
                return generated.map((image) => {
                  const voteCount = voteCounts.get(image._id) ?? 0;
                  return {
                    _id: image._id,
                    imageUrl: image.imageUrl,
                    promptText: prompt.text,
                    ...(revealed
                      ? {
                          authorName: nameById.get(prompt.playerId) ?? "Guest",
                          voteCount,
                          isWinner: maxVotes > 0 && voteCount === maxVotes,
                        }
                      : {}),
                  };
                });
              })
            )
          : [];

      const card = await ctx.db.get(roundDoc.questionCardId);
      const eligible = calculateVotingEligibility(
        players.filter((player) => player.status === "connected"),
        prompts
      ).filter((entry) => entry.isEligible);
      const votedIds = new Set(votes.map((vote) => vote.voterId));

      round = {
        status: roundDoc.status,
        phaseEndTime: roundDoc.phaseEndTime,
        phaseDurationMs: getPhaseDuration(
          roundDoc.status,
          getPromptPhaseDurationMs(room.settings.timePerRound)
        ),
        question: roundDoc.customPromptText ?? card?.text ?? "Unknown question",
        submittedCount: prompts.length,
        generationExpectedCount: roundDoc.generationExpectedCount ?? 0,
        generationCompletedCount: roundDoc.generationCompletedCount ?? 0,
        votedCount: eligible.filter(({ playerId }) => votedIds.has(playerId)).length,
        voterCount: eligible.length,
        images: sortByImageId(images.flat()),
        ...(revealed && roundDoc.roastLines ? { roastLines: roundDoc.roastLines } : {}),
      };
    }

    return {
      code: room.code,
      name: room.name,
      status: room.status,
      joinPath: `/join/${room.code}`,
      currentRound,
      totalRounds: room.settings.roundsPerGame,
      enableVoiceHost: room.settings.enableVoiceHost !== false,
      players: players.map((player) => ({
        _id: player._id,
        displayName: nameById.get(player._id) ?? "Guest",
        score: player.score,
        connected: player.status === "connected",
        hasSubmitted: submitterIds.has(player._id),
      })),
      round,
    };
  },
});
