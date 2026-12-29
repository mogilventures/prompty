import { mutation, query } from "../_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { attributionValidator, recordEvent } from "../lib/events";

export const getRoomPreviewByCode = query({
  args: {
    code: v.string(),
  },
  returns: v.union(
    v.object({
      exists: v.literal(false),
    }),
    v.object({
      exists: v.literal(true),
      roomName: v.string(),
      status: v.union(
        v.literal("waiting"),
        v.literal("starting"),
        v.literal("playing"),
        v.literal("finished")
      ),
      playerCount: v.float64(),
      maxPlayers: v.float64(),
      isFull: v.boolean(),
      allowLateJoin: v.boolean(),
    })
  ),
  handler: async (ctx, args) => {
    const normalizedCode = args.code.trim().toUpperCase();
    if (!normalizedCode) {
      return { exists: false as const };
    }

    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", normalizedCode))
      .unique();

    if (!room) {
      return { exists: false as const };
    }

    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();

    const activePlayerCount = players.filter((p) => p.status !== "kicked").length;

    return {
      exists: true as const,
      roomName: room.name,
      status: room.status,
      playerCount: activePlayerCount,
      maxPlayers: room.settings.maxPlayers,
      isFull: activePlayerCount >= room.settings.maxPlayers,
      allowLateJoin: room.settings.allowLateJoin,
    };
  },
});

export const joinRoom = mutation({
  args: {
    code: v.string(),
    attribution: v.optional(attributionValidator),
  },
  returns: v.object({
    roomId: v.id("rooms"),
    success: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    if (user.isAnonymous) {
      if (!user.onboardingCompleted || !user.displayName?.trim()) {
        throw new Error("Please set a nickname before joining a room");
      }
    } else if (!user.onboardingCompleted) {
      throw new Error("Please complete onboarding first");
    }

    const normalizedCode = args.code.trim().toUpperCase();

    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", normalizedCode))
      .unique();

    if (!room) {
      throw new Error("Room not found");
    }

    if (room.status === "finished") {
      throw new Error("Game has ended");
    }

    if (room.status !== "waiting" && !room.settings.allowLateJoin) {
      throw new Error("Game already started");
    }

    const existingPlayer = await ctx.db
      .query("players")
      .withIndex("by_room_and_user", (q) =>
        q.eq("roomId", room._id).eq("userId", user._id)
      )
      .unique();

    if (existingPlayer) {
      if (existingPlayer.status === "kicked") {
        throw new Error("You have been kicked from this room");
      }

      await ctx.db.patch(existingPlayer._id, {
        status: "connected",
        lastSeenAt: Date.now(),
      });
    } else {
      const roomPlayers = await ctx.db
        .query("players")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .collect();
      const activePlayers = roomPlayers.filter((p) => p.status !== "kicked");

      if (activePlayers.length >= room.settings.maxPlayers) {
        throw new Error("Room is full");
      }

      await ctx.db.insert("players", {
        roomId: room._id,
        userId: user._id,
        status: "connected",
        isHost: false,
        score: 0,
        joinedAt: Date.now(),
        lastSeenAt: Date.now(),
      });

      await recordEvent(ctx, {
        name: "player_joined",
        userId: user._id,
        roomId: room._id,
        attribution: args.attribution,
        props: {
          isGuest: user.isAnonymous === true,
          isLateJoin: room.status !== "waiting",
        },
      });
    }

    return { roomId: room._id, success: true };
  },
});
