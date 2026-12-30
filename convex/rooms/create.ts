import { mutation, type MutationCtx } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  GAME_CONFIG,
  GUEST_HOST_DEFAULT_NAME,
  GUEST_HOST_DEFAULT_ROOM_NAME,
  GUEST_HOST_MAX_PLAYERS,
  GUEST_HOST_MAX_ROUNDS,
} from "../lib/constants";
import {
  SOLO_DEFAULT_PLAYER_NAME,
  SOLO_DEFAULT_TIME_PER_ROUND,
  SOLO_MAX_ROUNDS,
  selectGremlinPersonas,
  type GremlinPersona,
} from "../lib/gremlins";
import { assertValidPromptPackCategories } from "../lib/promptPacks";
import { attributionValidator, recordEvent } from "../lib/events";
import { assertValidRoomLimits, createDisplayToken, generateRoomCode } from "./helpers";

async function allocateUniqueRoomCode(ctx: MutationCtx): Promise<string> {
  let code = "";
  let attempts = 0;
  while (attempts < 10) {
    code = generateRoomCode();
    const existing = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    if (!existing) {
      return code;
    }
    attempts++;
  }
  throw new Error("Could not generate unique room code");
}

async function getOrCreateGremlinUser(
  ctx: MutationCtx,
  persona: GremlinPersona,
  now: number
): Promise<Id<"users">> {
  const existing = await ctx.db
    .query("users")
    .withIndex("by_username", (q) => q.eq("username", persona.username))
    .unique();

  if (existing) {
    return existing._id;
  }

  return await ctx.db.insert("users", {
    username: persona.username,
    displayName: persona.name,
    isAnonymous: true,
    onboardingCompleted: true,
    isNewUser: false,
    lastActiveAt: now,
    gamesPlayed: 0,
    gamesWon: 0,
    totalScore: 0,
  });
}

export const createRoom = mutation({
  args: {
    name: v.string(),
    settings: v.optional(
      v.object({
        maxPlayers: v.optional(v.float64()),
        roundsPerGame: v.optional(v.float64()),
        timePerRound: v.optional(v.float64()),
        isPrivate: v.optional(v.boolean()),
        categories: v.optional(v.array(v.string())),
        enableVoiceHost: v.optional(v.boolean()),
        workSafeStrict: v.optional(v.boolean()),
      })
    ),
    attribution: v.optional(attributionValidator),
  },
  returns: v.object({
    roomId: v.id("rooms"),
    code: v.string(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    if (user.isAnonymous) {
      throw new Error("Please sign in with email to host a room.");
    }

    if (!user.onboardingCompleted) {
      throw new Error("Please complete onboarding first");
    }

    assertValidRoomLimits(args.settings ?? {});

    const code = await allocateUniqueRoomCode(ctx);

    const validatedCategories =
      args.settings?.categories !== undefined
        ? assertValidPromptPackCategories(args.settings.categories)
        : undefined;

    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      code,
      name: args.name,
      hostId: user._id,
      status: "waiting",
      settings: {
        maxPlayers: args.settings?.maxPlayers ?? GAME_CONFIG.DEFAULT_MAX_PLAYERS,
        roundsPerGame:
          args.settings?.roundsPerGame ?? GAME_CONFIG.DEFAULT_ROUNDS_PER_GAME,
        timePerRound:
          args.settings?.timePerRound ?? GAME_CONFIG.DEFAULT_TIME_PER_ROUND,
        isPrivate: args.settings?.isPrivate ?? false,
        allowLateJoin: true,
        ...(validatedCategories !== undefined
          ? { categories: validatedCategories }
          : {}),
        enableVoiceHost: args.settings?.enableVoiceHost ?? true,
        ...(args.settings?.workSafeStrict !== undefined
          ? { workSafeStrict: args.settings.workSafeStrict }
          : {}),
      },
      displayToken: createDisplayToken(),
      createdAt: now,
    });

    await ctx.db.insert("players", {
      roomId,
      userId: user._id,
      status: "connected",
      isHost: true,
      score: 0,
      joinedAt: now,
      lastSeenAt: now,
    });

    await recordEvent(ctx, {
      name: "room_created",
      userId: user._id,
      roomId,
      attribution: args.attribution,
    });

    return { roomId, code };
  },
});

export const createGuestMultiplayerRoom = mutation({
  args: {
    name: v.optional(v.string()),
    displayName: v.optional(v.string()),
    settings: v.optional(
      v.object({
        maxPlayers: v.optional(v.float64()),
        roundsPerGame: v.optional(v.float64()),
        timePerRound: v.optional(v.float64()),
        isPrivate: v.optional(v.boolean()),
        categories: v.optional(v.array(v.string())),
        enableVoiceHost: v.optional(v.boolean()),
        workSafeStrict: v.optional(v.boolean()),
      })
    ),
    attribution: v.optional(attributionValidator),
  },
  returns: v.object({
    roomId: v.id("rooms"),
    code: v.string(),
    resumed: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("User not found");

    if (user.isAnonymous !== true || Boolean(user.email)) {
      throw new ConvexError(
        "Use standard room creation for signed-in accounts."
      );
    }

    const now = Date.now();
    const existingHostedRooms = await ctx.db
      .query("rooms")
      .withIndex("by_host", (q) => q.eq("hostId", user._id))
      .collect();

    const existingMultiplayerRooms = existingHostedRooms.filter(
      (room) => room.isSolo !== true
    );

    const activeGuestRoom = existingMultiplayerRooms
      .filter((room) => room.status !== "finished")
      .sort((a, b) => b.createdAt - a.createdAt)[0];

    if (activeGuestRoom) {
      const existingHostPlayer = await ctx.db
        .query("players")
        .withIndex("by_room_and_user", (q) =>
          q.eq("roomId", activeGuestRoom._id).eq("userId", user._id)
        )
        .unique();

      if (existingHostPlayer && existingHostPlayer.status === "disconnected") {
        await ctx.db.patch(existingHostPlayer._id, {
          status: "connected",
          lastSeenAt: now,
        });
      }

      return {
        roomId: activeGuestRoom._id,
        code: activeGuestRoom.code,
        resumed: true,
      };
    }

    if (
      existingMultiplayerRooms.some(
        (room) => room.status === "finished" && room.startedAt !== undefined
      )
    ) {
      throw new ConvexError(
        "Sign in with email to host more games — your first guest room is already complete!"
      );
    }

    assertValidRoomLimits(args.settings ?? {});

    if (
      args.settings?.roundsPerGame !== undefined &&
      args.settings.roundsPerGame > GUEST_HOST_MAX_ROUNDS
    ) {
      throw new ConvexError(
        `Free guest rooms are capped at ${GUEST_HOST_MAX_ROUNDS} rounds.`
      );
    }

    if (
      args.settings?.maxPlayers !== undefined &&
      args.settings.maxPlayers > GUEST_HOST_MAX_PLAYERS
    ) {
      throw new ConvexError(
        `Free guest rooms are capped at ${GUEST_HOST_MAX_PLAYERS} players.`
      );
    }

    const requestedName = args.displayName?.trim();
    const validRequestedName =
      requestedName && requestedName.length >= 2 && requestedName.length <= 24
        ? requestedName
        : undefined;
    const resolvedDisplayName =
      validRequestedName ??
      (user.displayName?.trim() || GUEST_HOST_DEFAULT_NAME);

    await ctx.db.patch(user._id, {
      displayName: resolvedDisplayName,
      onboardingCompleted: true,
      isNewUser: false,
      lastActiveAt: now,
    });

    const code = await allocateUniqueRoomCode(ctx);
    const validatedCategories =
      args.settings?.categories !== undefined
        ? assertValidPromptPackCategories(args.settings.categories)
        : undefined;
    const roomName =
      args.name?.trim().slice(0, 60) || GUEST_HOST_DEFAULT_ROOM_NAME;

    const roomId = await ctx.db.insert("rooms", {
      code,
      name: roomName,
      hostId: user._id,
      status: "waiting",
      isGuestHosted: true,
      settings: {
        maxPlayers: args.settings?.maxPlayers ?? GUEST_HOST_MAX_PLAYERS,
        roundsPerGame: args.settings?.roundsPerGame ?? GUEST_HOST_MAX_ROUNDS,
        timePerRound:
          args.settings?.timePerRound ?? GAME_CONFIG.DEFAULT_TIME_PER_ROUND,
        isPrivate: args.settings?.isPrivate ?? false,
        allowLateJoin: true,
        ...(validatedCategories !== undefined
          ? { categories: validatedCategories }
          : {}),
        enableVoiceHost: args.settings?.enableVoiceHost ?? true,
        ...(args.settings?.workSafeStrict !== undefined
          ? { workSafeStrict: args.settings.workSafeStrict }
          : {}),
      },
      displayToken: createDisplayToken(),
      createdAt: now,
    });

    await ctx.db.insert("players", {
      roomId,
      userId: user._id,
      status: "connected",
      isHost: true,
      score: 0,
      joinedAt: now,
      lastSeenAt: now,
    });

    await recordEvent(ctx, {
      name: "room_created",
      userId: user._id,
      roomId,
      attribution: args.attribution,
    });

    return { roomId, code, resumed: false };
  },
});

export const createSoloRoom = mutation({
  args: {
    displayName: v.optional(v.string()),
    botCount: v.optional(v.float64()),
    categories: v.optional(v.array(v.string())),
    autoStart: v.optional(v.boolean()),
    attribution: v.optional(attributionValidator),
  },
  returns: v.object({
    roomId: v.id("rooms"),
    code: v.string(),
    autoStarted: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    const now = Date.now();
    const requestedName = args.displayName?.trim();
    const validRequestedName =
      requestedName && requestedName.length >= 2 && requestedName.length <= 24
        ? requestedName
        : undefined;

    if (user.isAnonymous === true) {
      const existingHostedRooms = await ctx.db
        .query("rooms")
        .withIndex("by_host", (q) => q.eq("hostId", user._id))
        .collect();

      const existingSoloRooms = existingHostedRooms.filter(
        (room) => room.isSolo === true
      );

      const activeSoloRoom = existingSoloRooms
        .filter((room) => room.status !== "finished")
        .sort((a, b) => b.createdAt - a.createdAt)[0];

      if (activeSoloRoom) {
        const existingHostPlayer = await ctx.db
          .query("players")
          .withIndex("by_room_and_user", (q) =>
            q.eq("roomId", activeSoloRoom._id).eq("userId", user._id)
          )
          .unique();

        if (existingHostPlayer && existingHostPlayer.status === "disconnected") {
          await ctx.db.patch(existingHostPlayer._id, {
            status: "connected",
            lastSeenAt: now,
          });
        }

        return {
          roomId: activeSoloRoom._id,
          code: activeSoloRoom.code,
          autoStarted: activeSoloRoom.status !== "waiting",
        };
      }

      if (existingSoloRooms.some((room) => room.status === "finished")) {
        throw new ConvexError(
          "You've already played your free guest solo game. Sign in with email to host more games!"
        );
      }

      const resolvedDisplayName =
        validRequestedName ??
        (user.displayName?.trim() || SOLO_DEFAULT_PLAYER_NAME);
      await ctx.db.patch(user._id, {
        displayName: resolvedDisplayName,
        onboardingCompleted: true,
        isNewUser: false,
        lastActiveAt: now,
      });
    } else if (!user.displayName && validRequestedName) {
      await ctx.db.patch(user._id, {
        displayName: validRequestedName,
        lastActiveAt: now,
      });
    }

    const code = await allocateUniqueRoomCode(ctx);
    const validatedCategories =
      args.categories !== undefined
        ? assertValidPromptPackCategories(args.categories)
        : undefined;

    const personas = selectGremlinPersonas(args.botCount);
    const autoStart = args.autoStart !== false;
    const maxPlayers = Math.max(6, 1 + personas.length);

    const roomId = await ctx.db.insert("rooms", {
      code,
      name: "Solo vs AI Gremlins",
      hostId: user._id,
      status: autoStart ? "starting" : "waiting",
      isSolo: true,
      settings: {
        maxPlayers,
        roundsPerGame: SOLO_MAX_ROUNDS,
        timePerRound: SOLO_DEFAULT_TIME_PER_ROUND,
        isPrivate: true,
        allowLateJoin: true,
        ...(validatedCategories !== undefined
          ? { categories: validatedCategories }
          : {}),
      },
      ...(autoStart
        ? {
            currentRound: 1,
            startedAt: now,
            currentGameId: crypto.randomUUID(),
          }
        : {}),
      displayToken: createDisplayToken(),
      createdAt: now,
    });

    await ctx.db.insert("players", {
      roomId,
      userId: user._id,
      status: "connected",
      isHost: true,
      isBot: false,
      score: 0,
      joinedAt: now,
      lastSeenAt: now,
    });

    for (let i = 0; i < personas.length; i++) {
      const persona = personas[i];
      const botUserId = await getOrCreateGremlinUser(ctx, persona, now);
      await ctx.db.insert("players", {
        roomId,
        userId: botUserId,
        status: "connected",
        isHost: false,
        isBot: true,
        botPersona: persona.id,
        score: 0,
        joinedAt: now + i + 1,
        lastSeenAt: now,
      });
    }

    await recordEvent(ctx, {
      name: "room_created",
      userId: user._id,
      roomId,
      attribution: args.attribution,
    });

    if (autoStart) {
      await ctx.scheduler.runAfter(0, internal.game.initializeGame, {
        roomId,
      });
      await recordEvent(ctx, {
        name: "game_started",
        userId: user._id,
        roomId,
        props: {
          playerCount: 1 + personas.length,
          roundsPerGame: SOLO_MAX_ROUNDS,
        },
      });
    }

    return { roomId, code, autoStarted: autoStart };
  },
});
