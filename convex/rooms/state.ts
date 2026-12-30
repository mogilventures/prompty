import { query } from "../_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { getPlayerDisplayName, isValidVotableImage } from "../lib/gameLogic";

export const getRoomState = query({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.union(
    v.null(),
    v.object({
      room: v.object({
        _id: v.id("rooms"),
        code: v.string(),
        name: v.string(),
        status: v.string(),
        isSolo: v.optional(v.boolean()),
        isGuestHosted: v.optional(v.boolean()),
        settings: v.object({
          maxPlayers: v.float64(),
          roundsPerGame: v.float64(),
          timePerRound: v.float64(),
          isPrivate: v.boolean(),
          allowLateJoin: v.boolean(),
          categories: v.optional(v.array(v.string())),
          enableVoiceHost: v.optional(v.boolean()),
          workSafeStrict: v.optional(v.boolean()),
        }),
        customDeckId: v.optional(v.id("customDecks")),
        customDeck: v.optional(
          v.object({
            _id: v.id("customDecks"),
            title: v.string(),
            occasion: v.union(
              v.literal("bachelorette"),
              v.literal("wedding"),
              v.literal("birthday"),
              v.literal("corporate"),
              v.literal("custom")
            ),
            honoreeName: v.optional(v.string()),
            promptCount: v.float64(),
          })
        ),
        currentRound: v.optional(v.float64()),
        startedAt: v.optional(v.float64()),
      }),
      players: v.array(v.object({
        _id: v.id("players"),
        userId: v.id("users"),
        username: v.string(),
        displayName: v.string(),
        status: v.string(),
        isHost: v.boolean(),
        isBot: v.optional(v.boolean()),
        botPersona: v.optional(v.string()),
        score: v.float64(),
      })),
      isHost: v.boolean(),
      canStart: v.boolean(),
    })
  ),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;

    const userId = await getAuthUserId(ctx);
    const currentUser = userId ? await ctx.db.get(userId) : null;

    const allRoomPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();
    const players = allRoomPlayers.filter((player) => player.status !== "kicked");

    const visiblePlayers = players.filter(
      (player) => !(player.isBot === true && player.status === "disconnected")
    );

    const playersWithInfo = await Promise.all(
      visiblePlayers.map(async (player) => {
        const user = await ctx.db.get(player.userId);
        return {
          _id: player._id,
          userId: player.userId,
          username: user?.username ?? "Guest",
          displayName: getPlayerDisplayName(user),
          status: player.status,
          isHost: player.isHost,
          ...(player.isBot ? { isBot: true } : {}),
          ...(player.botPersona ? { botPersona: player.botPersona } : {}),
          score: player.score,
        };
      })
    );

    const connectedPlayers = playersWithInfo.filter(p => p.status === "connected");
    const isRoomMember =
      currentUser !== null &&
      players.some((player) => player.userId === currentUser._id);
    const attachedDeck =
      isRoomMember && room.customDeckId
        ? await ctx.db.get(room.customDeckId)
        : null;

    return {
      room: {
        _id: room._id,
        code: room.code,
        name: room.name,
        status: room.status,
        ...(room.isSolo ? { isSolo: true } : {}),
        ...(room.isGuestHosted ? { isGuestHosted: true } : {}),
        settings: room.settings,
        ...(isRoomMember && room.customDeckId ? { customDeckId: room.customDeckId } : {}),
        ...(attachedDeck
          ? {
              customDeck: {
                _id: attachedDeck._id,
                title: attachedDeck.title,
                occasion: attachedDeck.occasion,
                ...(attachedDeck.honoreeName !== undefined
                  ? { honoreeName: attachedDeck.honoreeName }
                  : {}),
                promptCount: attachedDeck.prompts.length,
              },
            }
          : {}),
        currentRound: room.currentRound,
        startedAt: room.startedAt,
      },
      players: playersWithInfo,
      isHost: currentUser?._id === room.hostId,
      canStart:
        (room.status === "waiting" || room.status === "starting") &&
        connectedPlayers.length >= 2,
    };
  },
});

export const getPublicRooms = query({
  args: {},
  returns: v.array(v.object({
    _id: v.id("rooms"),
    code: v.string(),
    name: v.string(),
    hostName: v.string(),
    playerCount: v.float64(),
    maxPlayers: v.float64(),
    status: v.string(),
  })),
  handler: async (ctx) => {
    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", "waiting"))
      .collect();

    const publicRooms = rooms.filter((r) => !r.settings.isPrivate && !r.isSolo);

    const roomsWithInfo = await Promise.all(
      publicRooms.slice(0, 20).map(async (room) => {
        const host = await ctx.db.get(room.hostId);
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", room._id))
          .filter((q) => q.eq(q.field("status"), "connected"))
          .collect();

        return {
          _id: room._id,
          code: room.code,
          name: room.name,
          hostName: getPlayerDisplayName(host),
          playerCount: players.length,
          maxPlayers: room.settings.maxPlayers,
          status: room.status,
        };
      })
    );

    return roomsWithInfo;
  },
});

export const getUserRecentGames = query({
  args: {},
  returns: v.array(
    v.object({
      roomId: v.id("rooms"),
      roomName: v.string(),
      roomCode: v.string(),
      finishedAt: v.float64(),
      playerCount: v.float64(),
      placement: v.float64(),
      score: v.float64(),
    })
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const playerEntries = await ctx.db
      .query("players")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(50);

    const activeEntries = playerEntries.filter((p) => p.status !== "kicked");

    const entriesWithRooms = await Promise.all(
      activeEntries.map(async (player) => {
        const room = await ctx.db.get(player.roomId);
        return { player, room };
      })
    );

    const finishedEntries = entriesWithRooms
      .filter(
        (entry): entry is { player: (typeof activeEntries)[number]; room: NonNullable<typeof entry.room> } =>
          entry.room !== null && entry.room.status === "finished"
      )
      .sort(
        (a, b) =>
          (b.room.finishedAt ?? b.room._creationTime) -
          (a.room.finishedAt ?? a.room._creationTime)
      )
      .slice(0, 10);

    const recentGames = await Promise.all(
      finishedEntries.map(async ({ player, room }) => {
        const roomPlayers = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", room._id))
          .collect();

        const activeRoomPlayers = roomPlayers.filter(
          (p) =>
            p.status !== "kicked" &&
            !(p.isBot === true && p.status === "disconnected")
        );
        const higherScoreCount = activeRoomPlayers.filter(
          (p) => p.score > player.score
        ).length;

        return {
          roomId: room._id,
          roomName: room.name,
          roomCode: room.code,
          finishedAt: room.finishedAt ?? room._creationTime,
          playerCount: activeRoomPlayers.length,
          placement: higherScoreCount + 1,
          score: player.score,
        };
      })
    );

    return recentGames;
  },
});

export const getPlatformStats = query({
  args: {},
  returns: v.object({
    gamesPlayed: v.float64(),
    activeRooms: v.float64(),
    imagesGenerated: v.float64(),
  }),
  handler: async (ctx) => {
    const [finishedRooms, playingRooms, waitingRooms, recentImages] =
      await Promise.all([
        ctx.db
          .query("rooms")
          .withIndex("by_status", (q) => q.eq("status", "finished"))
          .take(1000),
        ctx.db
          .query("rooms")
          .withIndex("by_status", (q) => q.eq("status", "playing"))
          .take(200),
        ctx.db
          .query("rooms")
          .withIndex("by_status", (q) => q.eq("status", "waiting"))
          .take(200),
        ctx.db
          .query("generatedImages")
          .withIndex("by_generation_time")
          .order("desc")
          .take(1000),
      ]);

    const validImageCount = recentImages.filter(isValidVotableImage).length;

    return {
      gamesPlayed: finishedRooms.length,
      activeRooms: playingRooms.length + waitingRooms.length,
      imagesGenerated: validImageCount,
    };
  },
});
