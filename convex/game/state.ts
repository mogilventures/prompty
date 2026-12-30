import { query } from "../_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  countVotesPerImage,
  getPlayerDisplayName,
  isValidVotableImage,
  sortByImageId,
} from "../lib/gameLogic";
import {
  readRoast,
  roastAudioStatusValidator,
  roastLineValidator,
  type RoastAudioStatus,
  type RoastLine,
} from "../lib/roast";

export const PRIVATE_CUSTOM_PROMPT_PLACEHOLDER = "[Private Custom Prompt]";

export const getGameState = query({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.union(
    v.null(),
    v.object({
      room: v.object({
        code: v.string(),
        status: v.string(),
        isSolo: v.optional(v.boolean()),
        currentRound: v.optional(v.float64()),
        totalRounds: v.float64(),
      }),
      round: v.optional(
        v.object({
          _id: v.id("rounds"),
          status: v.string(),
          phaseEndTime: v.optional(v.float64()),
          question: v.string(),
          generationExpectedCount: v.optional(v.float64()),
          generationCompletedCount: v.optional(v.float64()),
          generationError: v.optional(v.string()),
          roastLines: v.optional(v.array(roastLineValidator)),
          roastAudioUrl: v.optional(v.string()),
          roastAudioStatus: v.optional(roastAudioStatusValidator),
        })
      ),
      players: v.array(
        v.object({
          _id: v.id("players"),
          displayName: v.string(),
          score: v.float64(),
          hasSubmitted: v.boolean(),
          hasVoted: v.boolean(),
          isBot: v.optional(v.boolean()),
          botPersona: v.optional(v.string()),
        })
      ),
      images: v.array(
        v.object({
          _id: v.id("generatedImages"),
          promptId: v.id("prompts"),
          imageUrl: v.string(),
          error: v.optional(v.string()),
          promptText: v.string(),
          authorPlayerId: v.optional(v.id("players")),
          authorName: v.optional(v.string()),
          authorIsBot: v.optional(v.boolean()),
          voteCount: v.float64(),
          isWinner: v.boolean(),
          isOwn: v.boolean(),
        })
      ),
      myPrompt: v.optional(v.string()),
      myVote: v.optional(v.id("generatedImages")),
    })
  ),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;

    const userId = await getAuthUserId(ctx);
    const currentUser = userId ? await ctx.db.get(userId) : null;

    const currentPlayer = currentUser
      ? await ctx.db
          .query("players")
          .withIndex("by_room_and_user", (q) =>
            q.eq("roomId", args.roomId).eq("userId", currentUser._id)
          )
          .unique()
      : null;

    const isRoomMember =
      userId !== null &&
      (room.hostId === userId ||
        (currentPlayer !== null && currentPlayer.status !== "kicked"));

    let round:
      | {
          _id: Id<"rounds">;
          status: string;
          phaseEndTime: number | undefined;
          question: string;
          generationExpectedCount: number | undefined;
          generationCompletedCount: number | undefined;
          generationError: string | undefined;
          roastLines?: RoastLine[];
          roastAudioUrl?: string;
          roastAudioStatus?: RoastAudioStatus;
        }
      | undefined = undefined;

    const currentRoundNum = room.currentRound;
    if (currentRoundNum) {
      const roundData = await ctx.db
        .query("rounds")
        .withIndex("by_room_and_number", (q) =>
          q.eq("roomId", args.roomId).eq("roundNumber", currentRoundNum)
        )
        .order("desc")
        .first();

      if (roundData) {
        const card = await ctx.db.get(roundData.questionCardId);
        const question =
          roundData.customPromptText !== undefined
            ? isRoomMember
              ? roundData.customPromptText
              : PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
            : (card?.text ?? "Unknown question");
        const roastVisible =
          (roundData.status === "results" || roundData.status === "complete") &&
          (isRoomMember || roundData.customPromptText === undefined);
        round = {
          _id: roundData._id,
          status: roundData.status,
          phaseEndTime: roundData.phaseEndTime,
          question,
          generationExpectedCount: roundData.generationExpectedCount,
          generationCompletedCount: roundData.generationCompletedCount,
          generationError: roundData.generationError,
          ...(roastVisible ? await readRoast(ctx, roundData) : {}),
        };
      }
    }

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .filter((q) => q.neq(q.field("status"), "kicked"))
      .collect();

    const visiblePlayers = allPlayers.filter(
      (player) => !(player.isBot === true && player.status === "disconnected")
    );

    const playerMetaById = new Map<
      Id<"players">,
      { displayName: string; isBot: boolean }
    >();
    await Promise.all(
      allPlayers.map(async (player) => {
        const user = await ctx.db.get(player.userId);
        playerMetaById.set(player._id, {
          displayName: getPlayerDisplayName(user),
          isBot: player.isBot === true,
        });
      })
    );

    const playersWithInfo = await Promise.all(
      visiblePlayers.map(async (player) => {
        const meta = playerMetaById.get(player._id);

        const hasSubmitted = round
          ? !!(await ctx.db
              .query("prompts")
              .withIndex("by_round_and_player", (q) =>
                q.eq("roundId", round._id).eq("playerId", player._id)
              )
              .unique())
          : false;

        const hasVoted = round
          ? !!(await ctx.db
              .query("votes")
              .withIndex("by_round_and_voter", (q) =>
                q.eq("roundId", round._id).eq("voterId", player._id)
              )
              .unique())
          : false;

        return {
          _id: player._id,
          displayName: meta?.displayName ?? "Guest",
          score: player.score,
          hasSubmitted,
          hasVoted,
          ...(player.isBot ? { isBot: true } : {}),
          ...(player.botPersona ? { botPersona: player.botPersona } : {}),
        };
      })
    );

    let images: Array<{
      _id: Id<"generatedImages">;
      promptId: Id<"prompts">;
      imageUrl: string;
      error?: string;
      promptText: string;
      authorPlayerId?: Id<"players">;
      authorName?: string;
      authorIsBot?: boolean;
      voteCount: number;
      isWinner: boolean;
      isOwn: boolean;
    }> = [];

    const revealed = round?.status === "results" || round?.status === "complete";
    if (round && (round.status === "voting" || revealed)) {
      const prompts = await ctx.db
        .query("prompts")
        .withIndex("by_round", (q) => q.eq("roundId", round._id))
        .collect();

      const votes = await ctx.db
        .query("votes")
        .withIndex("by_round", (q) => q.eq("roundId", round._id))
        .collect();

      const generated = await Promise.all(
        prompts.map(async (prompt) => {
          const promptImages = await ctx.db
            .query("generatedImages")
            .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
            .collect();

          return promptImages.map((image) => ({ image, prompt }));
        })
      ).then((results) => results.flat());

      const voteCounts = countVotesPerImage(votes);
      const maxVotes = generated.reduce(
        (max, { image }) =>
          isValidVotableImage(image)
            ? Math.max(max, voteCounts.get(image._id) ?? 0)
            : max,
        0
      );

      images = sortByImageId(
        generated.map(({ image, prompt }) => {
          const author = playerMetaById.get(prompt.playerId);
          const voteCount = voteCounts.get(image._id) ?? 0;
          return {
            _id: image._id,
            promptId: prompt._id,
            imageUrl: image.imageUrl,
            ...(image.error ? { error: image.error } : {}),
            promptText: prompt.text,
            ...(revealed
              ? {
                  authorPlayerId: prompt.playerId,
                  authorName: author?.displayName ?? "Guest",
                  ...(author?.isBot ? { authorIsBot: true } : {}),
                }
              : {}),
            voteCount: revealed ? voteCount : 0,
            isWinner:
              revealed &&
              maxVotes > 0 &&
              voteCount === maxVotes &&
              isValidVotableImage(image),
            isOwn: currentPlayer?._id === prompt.playerId,
          };
        })
      );
    }

    const myPrompt =
      round && currentPlayer
        ? await ctx.db
            .query("prompts")
            .withIndex("by_round_and_player", (q) =>
              q.eq("roundId", round._id).eq("playerId", currentPlayer._id)
            )
            .unique()
        : null;

    const myVote =
      round && currentPlayer
        ? await ctx.db
            .query("votes")
            .withIndex("by_round_and_voter", (q) =>
              q.eq("roundId", round._id).eq("voterId", currentPlayer._id)
            )
            .unique()
        : null;

    return {
      room: {
        code: room.code,
        status: room.status,
        ...(room.isSolo ? { isSolo: true } : {}),
        currentRound: room.currentRound,
        totalRounds: room.settings.roundsPerGame,
      },
      round,
      players: playersWithInfo,
      images,
      myPrompt: myPrompt?.text,
      myVote: myVote?.imageId,
    };
  },
});

export const getGameSummary = query({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.union(
    v.null(),
    v.object({
      recapId: v.optional(v.id("gameRecaps")),
      roomId: v.id("rooms"),
      roomName: v.string(),
      roomCode: v.string(),
      isPrivate: v.boolean(),
      status: v.string(),
      isHost: v.boolean(),
      isSolo: v.optional(v.boolean()),
      isGuestHosted: v.optional(v.boolean()),
      startedAt: v.optional(v.float64()),
      finishedAt: v.optional(v.float64()),
      totalRounds: v.float64(),
      roundsPlayed: v.float64(),
      players: v.array(
        v.object({
          _id: v.id("players"),
          userId: v.id("users"),
          displayName: v.string(),
          score: v.float64(),
          isHost: v.boolean(),
          isBot: v.optional(v.boolean()),
          botPersona: v.optional(v.string()),
          rank: v.float64(),
        })
      ),
      roundHighlights: v.array(
        v.object({
          roundNumber: v.float64(),
          question: v.string(),
          winners: v.array(
            v.object({
              imageId: v.id("generatedImages"),
              imageUrl: v.string(),
              promptText: v.string(),
              authorName: v.string(),
              authorIsBot: v.optional(v.boolean()),
              voteCount: v.float64(),
              roundNumber: v.float64(),
            })
          ),
        })
      ),
      totalImagesGenerated: v.float64(),
    })
  ),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;

    const userId = await getAuthUserId(ctx);
    const isHost = userId !== null && room.hostId === userId;
    const currentPlayer =
      userId !== null
        ? await ctx.db
            .query("players")
            .withIndex("by_room_and_user", (q) =>
              q.eq("roomId", args.roomId).eq("userId", userId)
            )
            .unique()
        : null;
    const isRoomMember =
      isHost || (currentPlayer !== null && currentPlayer.status !== "kicked");

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const playerMetaById = new Map<
      Id<"players">,
      { displayName: string; isBot: boolean }
    >();
    const resolvedPlayers = await Promise.all(
      allPlayers.map(async (player) => {
        const user = await ctx.db.get(player.userId);
        const displayName = getPlayerDisplayName(user);
        playerMetaById.set(player._id, {
          displayName,
          isBot: player.isBot === true,
        });
        return { player, displayName };
      })
    );

    const activePlayers = resolvedPlayers
      .filter(
        ({ player }) =>
          player.status !== "kicked" &&
          !(player.isBot === true && player.status === "disconnected")
      )
      .sort((a, b) => {
        if (b.player.score !== a.player.score) {
          return b.player.score - a.player.score;
        }
        return a.player.joinedAt - b.player.joinedAt;
      });

    const rankedPlayers: Array<{
      _id: Id<"players">;
      userId: Id<"users">;
      displayName: string;
      score: number;
      isHost: boolean;
      isBot?: boolean;
      botPersona?: string;
      rank: number;
    }> = [];

    for (let i = 0; i < activePlayers.length; i++) {
      const { player, displayName } = activePlayers[i];
      const prev = rankedPlayers[i - 1];
      const rank = prev && prev.score === player.score ? prev.rank : i + 1;
      rankedPlayers.push({
        _id: player._id,
        userId: player.userId,
        displayName,
        score: player.score,
        isHost: player.isHost,
        ...(player.isBot ? { isBot: true } : {}),
        ...(player.botPersona ? { botPersona: player.botPersona } : {}),
        rank,
      });
    }

    const allRounds = await ctx.db
      .query("rounds")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const completedMatchRounds = allRounds.filter((r) => {
      if (r.status !== "complete") return false;
      if (room.startedAt !== undefined && r.startedAt < room.startedAt) return false;
      if (room.currentRound !== undefined && r.roundNumber > room.currentRound) return false;
      return true;
    });

    const latestByRoundNumber = new Map<number, Doc<"rounds">>();
    for (const round of completedMatchRounds) {
      const existing = latestByRoundNumber.get(round.roundNumber);
      if (!existing || round._creationTime > existing._creationTime) {
        latestByRoundNumber.set(round.roundNumber, round);
      }
    }

    const orderedRounds = Array.from(latestByRoundNumber.values()).sort(
      (a, b) => a.roundNumber - b.roundNumber
    );

    let totalImagesGenerated = 0;
    const roundHighlights: Array<{
      roundNumber: number;
      question: string;
      winners: Array<{
        imageId: Id<"generatedImages">;
        imageUrl: string;
        promptText: string;
        authorName: string;
        authorIsBot?: boolean;
        voteCount: number;
        roundNumber: number;
      }>;
    }> = [];

    for (const round of orderedRounds) {
      const [card, prompts, votes] = await Promise.all([
        ctx.db.get(round.questionCardId),
        ctx.db
          .query("prompts")
          .withIndex("by_round", (q) => q.eq("roundId", round._id))
          .collect(),
        ctx.db
          .query("votes")
          .withIndex("by_round", (q) => q.eq("roundId", round._id))
          .collect(),
      ]);

      const voteCounts = countVotesPerImage(votes);

      const promptImages = await Promise.all(
        prompts.map(async (prompt) => {
          const imgs = await ctx.db
            .query("generatedImages")
            .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
            .collect();
          return { prompt, imgs };
        })
      );

      const validEntries: Array<{
        imageId: Id<"generatedImages">;
        imageUrl: string;
        promptText: string;
        authorName: string;
        authorIsBot?: boolean;
        voteCount: number;
        roundNumber: number;
      }> = [];

      for (const { prompt, imgs } of promptImages) {
        const meta = playerMetaById.get(prompt.playerId);
        for (const img of imgs) {
          if (!isValidVotableImage(img)) continue;
          totalImagesGenerated += 1;
          validEntries.push({
            imageId: img._id,
            imageUrl: img.imageUrl,
            promptText: prompt.text,
            authorName: meta?.displayName ?? "Guest",
            ...(meta?.isBot ? { authorIsBot: true } : {}),
            voteCount: voteCounts.get(img._id) ?? 0,
            roundNumber: round.roundNumber,
          });
        }
      }

      const maxVotes = validEntries.reduce((max, entry) => Math.max(max, entry.voteCount), 0);
      const winners =
        maxVotes > 0
          ? validEntries.filter((entry) => entry.voteCount === maxVotes)
          : [];

      roundHighlights.push({
        roundNumber: round.roundNumber,
        question:
          round.customPromptText !== undefined
            ? isRoomMember
              ? round.customPromptText
              : PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
            : (card?.text ?? "Unknown question"),
        winners,
      });
    }

    const latestRecap =
      room.status === "finished"
        ? await ctx.db
            .query("gameRecaps")
            .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
            .order("desc")
            .first()
        : null;

    return {
      ...(latestRecap ? { recapId: latestRecap._id } : {}),
      roomId: room._id,
      roomName: room.name,
      roomCode: room.code,
      isPrivate: room.settings.isPrivate === true,
      status: room.status,
      isHost,
      ...(room.isSolo ? { isSolo: true } : {}),
      ...(room.isGuestHosted ? { isGuestHosted: true } : {}),
      startedAt: room.startedAt,
      finishedAt: room.finishedAt,
      totalRounds: room.settings.roundsPerGame,
      roundsPlayed: orderedRounds.length,
      players: rankedPlayers,
      roundHighlights,
      totalImagesGenerated,
    };
  },
});
