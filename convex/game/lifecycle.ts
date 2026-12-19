/**
 * Game Lifecycle Module
 * Handles game start, initialization, and end operations.
 */
import { mutation, internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { filterCardsByCategories } from "../lib/promptPacks";
import { getAuthUserId } from "@convex-dev/auth/server";
import { gameLog } from "../lib/logger";
import { getPromptPhaseDurationMs } from "./phases";

const log = gameLog.lifecycle;

/**
 * Start the game (called by host)
 */
export const startGame = mutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new Error("Room not found");

    const user = await ctx.db.get(userId);
    if (!user || user._id !== room.hostId) {
      throw new Error("Only the host can start the game");
    }

    if (room.status !== "waiting") {
      throw new Error("Game already started");
    }

    // Check minimum players
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .filter((q) => q.eq(q.field("status"), "connected"))
      .collect();

    if (players.length < 2) {
      throw new Error("Need at least 2 players to start");
    }

    // Update room status
    await ctx.db.patch(args.roomId, {
      status: "starting",
      startedAt: Date.now(),
      currentRound: 1,
    });

    // Schedule game initialization
    await ctx.scheduler.runAfter(0, internal.game.initializeGame, {
      roomId: args.roomId,
    });

    log.info("game_started", { roomId: args.roomId, playerCount: players.length });
    return null;
  },
});

/**
 * Internal function to ensure question cards exist
 */
export const ensureQuestionCards = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const existingCards = await ctx.db
      .query("questionCards")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .collect();

    if (existingCards.length > 0) {
      log.debug("question_cards_found", { count: existingCards.length });
      return null;
    }

    log.info("seeding_question_cards");

    // Call the existing seed function
    await ctx.runMutation(internal.admin.seedQuestionCardsInternal, {});

    return null;
  },
});

/**
 * Initialize the game (internal)
 */
export const initializeGame = internalMutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) throw new Error("Room not found");

    // Ensure question cards exist before proceeding
    await ctx.runMutation(internal.game.ensureQuestionCards, {});

    // Get active question cards filtered by room prompt pack settings
    const allActiveCards = await ctx.db
      .query("questionCards")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .collect();

    // This should never happen now, but keep as safety check
    if (allActiveCards.length === 0) {
      throw new Error("Failed to seed question cards");
    }

    const eligibleCards = filterCardsByCategories(
      allActiveCards,
      room.settings.categories
    );
    const randomCard =
      eligibleCards[Math.floor(Math.random() * eligibleCards.length)];
    const now = Date.now();
    const promptDurationMs = getPromptPhaseDurationMs(room.settings.timePerRound);
    const phaseEndTime = now + promptDurationMs;

    // Create first round
    const roundId = await ctx.db.insert("rounds", {
      roomId: args.roomId,
      roundNumber: 1,
      questionCardId: randomCard._id,
      status: "prompt",
      startedAt: now,
      phaseEndTime,
    });

    // Update room status
    await ctx.db.patch(args.roomId, {
      status: "playing",
    });

    // Schedule phase transition and store job ID for potential cancellation
    const scheduledJobId = await ctx.scheduler.runAt(
      phaseEndTime,
      internal.game.transitionPhase,
      { roundId }
    );

    // Store the scheduled job ID in the round for early progression
    await ctx.db.patch(roundId, {
      scheduledTransitionId: scheduledJobId,
    });

    log.info("game_initialized", {
      roomId: args.roomId,
      roundId,
      promptDurationMs,
    });
    return null;
  },
});

/**
 * End the game and persist lifetime player stats.
 */
export const endGame = internalMutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;

    // Idempotency guard: avoid double-counting stats if endGame is scheduled twice
    if (room.status === "finished") {
      return null;
    }

    await ctx.db.patch(args.roomId, {
      status: "finished",
      finishedAt: Date.now(),
    });

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const activePlayers = allPlayers.filter((p) => p.status !== "kicked");
    const topScore = activePlayers.reduce((max, p) => Math.max(max, p.score), 0);

    for (const player of activePlayers) {
      const user = await ctx.db.get(player.userId);
      if (!user) continue;

      const isWinner = topScore > 0 && player.score === topScore;
      await ctx.db.patch(user._id, {
        gamesPlayed: (user.gamesPlayed ?? 0) + 1,
        gamesWon: (user.gamesWon ?? 0) + (isWinner ? 1 : 0),
        totalScore: (user.totalScore ?? 0) + player.score,
      });
    }

    log.info("game_ended", {
      roomId: args.roomId,
      playerCount: activePlayers.length,
      topScore,
    });
    return null;
  },
});

/**
 * Reset a finished room back to waiting lobby so the group can play a rematch.
 * Host only.
 */
export const playAgain = mutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new Error("Room not found");

    if (room.hostId !== userId) {
      throw new Error("Only the host can start a rematch");
    }

    if (room.status !== "finished") {
      throw new Error("Game must be finished before playing again");
    }

    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    // Reset scores for all non-kicked players so reconnecting players don't keep stale scores
    const activePlayers = players.filter((p) => p.status !== "kicked");
    for (const player of activePlayers) {
      await ctx.db.patch(player._id, { score: 0 });
    }

    await ctx.db.patch(args.roomId, {
      status: "waiting",
      currentRound: undefined,
      startedAt: undefined,
      finishedAt: undefined,
    });

    log.info("play_again", {
      roomId: args.roomId,
      resetPlayers: activePlayers.length,
    });
    return null;
  },
});
