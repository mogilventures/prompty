import { mutation, internalMutation } from "../_generated/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import { GAME_CONFIG } from "../lib/constants";
import { gameLog } from "../lib/logger";
import { recordEvent } from "../lib/events";
import {
  findGameQuotaShortfall,
  getQuotaLimitsConfig,
  getUtcDayKey,
  isPaidHost,
} from "../lib/quota";
import {
  countGlobalImagesToday,
  countGuestHostImagesToday,
  countGuestSoloImagesToday,
  countHostImagesToday,
  getHostEntitlement,
  isGuestMultiplayerHost,
  isGuestSoloHost,
} from "../lib/quotaUsage";
import { getPromptPhaseDurationMs } from "./phases";
import { buildPublicRecapSnapshot } from "./scoring";
import { selectQuestionCardForRound } from "./rounds";

const log = gameLog.lifecycle;

const startGameResultValidator = v.union(
  v.object({ ok: v.literal(true) }),
  v.object({
    ok: v.literal(false),
    error: v.object({
      code: v.literal("QUOTA_EXCEEDED"),
      reason: v.union(
        v.literal("global_daily_limit"),
        v.literal("paid_global_daily_limit"),
        v.literal("host_daily_limit"),
        v.literal("guest_solo_daily_limit"),
        v.literal("guest_host_daily_limit")
      ),
      requiredImages: v.number(),
      remainingImages: v.number(),
      message: v.string(),
    }),
  })
);

type StartGameResult = Infer<typeof startGameResultValidator>;

export const startGame = mutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: startGameResultValidator,
  handler: async (ctx, args): Promise<StartGameResult> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room not found");

    if (userId !== room.hostId) {
      throw new ConvexError("Only the host can start the game");
    }

    const now = Date.now();
    const isStaleStart =
      room.status === "starting" &&
      now - (room.startedAt ?? room.createdAt) > GAME_CONFIG.STALE_START_MS;
    if (room.status !== "waiting" && !isStaleStart) {
      throw new ConvexError("Game already started");
    }

    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();
    const connectedCount = players.filter(
      (player) => player.status === "connected"
    ).length;

    if (connectedCount < 2) {
      throw new ConvexError("Need at least 2 players to start");
    }

    const dayKey = getUtcDayKey(now);
    const entitlement = await getHostEntitlement(ctx, room.hostId);
    const isGuestSolo = await isGuestSoloHost(ctx, room, room.hostId);
    const isGuestHost =
      !isGuestSolo && (await isGuestMultiplayerHost(ctx, room, room.hostId));
    const shortfall = findGameQuotaShortfall(
      {
        isGuestSolo,
        guestSoloUsedToday: isGuestSolo
          ? await countGuestSoloImagesToday(ctx, dayKey)
          : 0,
        isGuestHost,
        guestHostUsedToday: isGuestHost
          ? await countGuestHostImagesToday(ctx, dayKey)
          : 0,
        globalUsedToday:
          isGuestSolo || isGuestHost
            ? 0
            : await countGlobalImagesToday(
                ctx,
                dayKey,
                isPaidHost(entitlement, now)
              ),
        hostUsedToday: await countHostImagesToday(ctx, room.hostId, dayKey),
        entitlement,
        config: getQuotaLimitsConfig(),
        now,
      },
      connectedCount * room.settings.roundsPerGame
    );

    if (shortfall) {
      await recordEvent(ctx, {
        name: "quota_blocked",
        userId,
        roomId: args.roomId,
        props: {
          stage: "start_game",
          reason: shortfall.reason,
          requiredImages: shortfall.requiredImages,
          remainingImages: shortfall.remainingImages,
        },
      });
      log.info("start_blocked_by_quota", {
        roomId: args.roomId,
        reason: shortfall.reason,
      });
      return {
        ok: false,
        error: { code: "QUOTA_EXCEEDED", ...shortfall },
      };
    }

    await ctx.db.patch(args.roomId, {
      status: "starting",
      startedAt: now,
      currentRound: 1,
      currentGameId: room.currentGameId ?? crypto.randomUUID(),
    });

    await ctx.scheduler.runAfter(0, internal.game.initializeGame, {
      roomId: args.roomId,
    });

    if (!isStaleStart) {
      await recordEvent(ctx, {
        name: "game_started",
        userId,
        roomId: args.roomId,
        props: {
          playerCount: connectedCount,
          roundsPerGame: room.settings.roundsPerGame,
        },
      });
    }

    log.info("game_started", {
      roomId: args.roomId,
      playerCount: connectedCount,
    });
    return { ok: true };
  },
});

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

    await ctx.runMutation(internal.admin.seedQuestionCardsInternal, {});

    return null;
  },
});

export const initializeGame = internalMutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) throw new Error("Room not found");

    if (room.status !== "starting") return null;

    const previousRounds = await ctx.db
      .query("rounds")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const selectedCard = await selectQuestionCardForRound(
      ctx,
      room,
      previousRounds
    );
    const now = Date.now();
    const promptDurationMs = getPromptPhaseDurationMs(room.settings.timePerRound);
    const phaseEndTime = now + promptDurationMs;

    const roundId = await ctx.db.insert("rounds", {
      roomId: args.roomId,
      gameId: room.currentGameId,
      roundNumber: 1,
      questionCardId: selectedCard.questionCardId,
      ...(selectedCard.customPromptText !== undefined
        ? { customPromptText: selectedCard.customPromptText }
        : {}),
      status: "prompt",
      startedAt: now,
      phaseEndTime,
    });

    await ctx.db.patch(args.roomId, {
      status: "playing",
    });

    const scheduledJobId = await ctx.scheduler.runAt(
      phaseEndTime,
      internal.game.transitionPhase,
      { roundId, expectedStatus: "prompt" }
    );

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

export const endGame = internalMutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;

    if (room.status === "finished") {
      return null;
    }

    const finishedAt = Date.now();
    await ctx.db.patch(args.roomId, {
      status: "finished",
      finishedAt,
    });

    const snapshot = await buildPublicRecapSnapshot(
      ctx,
      { ...room, status: "finished", finishedAt },
      finishedAt
    );
    const recapId = await ctx.db.insert("gameRecaps", {
      roomId: args.roomId,
      ...snapshot,
    });

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const activePlayers = allPlayers.filter(
      (p) => p.status !== "kicked" && !(p.isBot === true && p.status === "disconnected")
    );
    const topScore = activePlayers.reduce((max, p) => Math.max(max, p.score), 0);

    for (const player of activePlayers) {
      if (player.isBot === true) continue;
      const user = await ctx.db.get(player.userId);
      if (!user) continue;

      const isWinner = topScore > 0 && player.score === topScore;
      await ctx.db.patch(user._id, {
        gamesPlayed: (user.gamesPlayed ?? 0) + 1,
        gamesWon: (user.gamesWon ?? 0) + (isWinner ? 1 : 0),
        totalScore: (user.totalScore ?? 0) + player.score,
      });
    }

    await recordEvent(ctx, {
      name: "game_completed",
      userId: room.hostId,
      roomId: args.roomId,
      props: {
        playerCount: activePlayers.length,
        roundsPerGame: room.settings.roundsPerGame,
        topScore,
      },
    });

    log.info("game_ended", {
      roomId: args.roomId,
      recapId,
      playerCount: activePlayers.length,
      topScore,
    });
    return null;
  },
});

export const playAgain = mutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room not found");

    if (room.hostId !== userId) {
      throw new ConvexError("Only the host can start a rematch");
    }

    const hostUser = await ctx.db.get(userId);
    if (room.isSolo && hostUser?.isAnonymous === true) {
      throw new ConvexError(
        "Your gremlins want a rematch — sign in with email to host full games with friends."
      );
    }
    if (hostUser?.isAnonymous === true) {
      throw new ConvexError(
        "Loved that round? Sign in with email to keep hosting & unlock the $4.99 Party Pack!"
      );
    }

    if (room.status !== "finished") {
      throw new ConvexError("Game must be finished before playing again");
    }

    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const activePlayers = players.filter((p) => p.status !== "kicked");
    for (const player of activePlayers) {
      await ctx.db.patch(player._id, { score: 0 });
    }

    await ctx.db.patch(args.roomId, {
      status: "waiting",
      currentGameId: crypto.randomUUID(),
      currentRound: undefined,
      startedAt: undefined,
      finishedAt: undefined,
    });

    await recordEvent(ctx, {
      name: "rematch_started",
      userId,
      roomId: args.roomId,
      props: {
        playerCount: activePlayers.length,
        ...(room.currentGameId ? { previousGameId: room.currentGameId } : {}),
      },
    });

    log.info("play_again", {
      roomId: args.roomId,
      resetPlayers: activePlayers.length,
    });
    return null;
  },
});
