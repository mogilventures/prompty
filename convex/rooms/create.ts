import { mutation } from "../_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { GAME_CONFIG } from "../lib/constants";
import { assertValidPromptPackCategories } from "../lib/promptPacks";
import { attributionValidator, recordEvent } from "../lib/events";
import { assertValidRoomLimits, generateRoomCode } from "./helpers";

export const createRoom = mutation({
  args: {
    name: v.string(),
    settings: v.optional(v.object({
      maxPlayers: v.optional(v.float64()),
      roundsPerGame: v.optional(v.float64()),
      timePerRound: v.optional(v.float64()),
      isPrivate: v.optional(v.boolean()),
      categories: v.optional(v.array(v.string())),
    })),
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

    let code: string = "";
    let attempts = 0;
    while (attempts < 10) {
      code = generateRoomCode();
      const existing = await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique();
      if (!existing) break;
      attempts++;
    }

    if (attempts >= 10) {
      throw new Error("Could not generate unique room code");
    }

    const validatedCategories =
      args.settings?.categories !== undefined
        ? assertValidPromptPackCategories(args.settings.categories)
        : undefined;

    const roomId = await ctx.db.insert("rooms", {
      code,
      name: args.name,
      hostId: user._id,
      status: "waiting",
      settings: {
        maxPlayers: args.settings?.maxPlayers ?? GAME_CONFIG.DEFAULT_MAX_PLAYERS,
        roundsPerGame: args.settings?.roundsPerGame ?? GAME_CONFIG.DEFAULT_ROUNDS_PER_GAME,
        timePerRound: args.settings?.timePerRound ?? GAME_CONFIG.DEFAULT_TIME_PER_ROUND,
        isPrivate: args.settings?.isPrivate ?? false,
        allowLateJoin: true,
        ...(validatedCategories !== undefined ? { categories: validatedCategories } : {}),
      },
      createdAt: Date.now(),
    });

    await ctx.db.insert("players", {
      roomId,
      userId: user._id,
      status: "connected",
      isHost: true,
      score: 0,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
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
