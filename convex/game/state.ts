/**
 * Game State Module
 * Handles game state queries for the frontend.
 */
import { query } from "../_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import { countVotesPerImage, sortByImageId } from "../lib/gameLogic";
import { roastLineValidator, type RoastLine } from "../lib/roast";

export const PRIVATE_CUSTOM_PROMPT_PLACEHOLDER = "[Private Custom Prompt]";

/**
 * Get current game state for frontend rendering
 */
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
          roastLines: v.optional(v.array(roastLineValidator)),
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
          promptText: v.string(),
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
          roastLines?: RoastLine[];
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
        round = {
          _id: roundData._id,
          status: roundData.status,
          phaseEndTime: roundData.phaseEndTime,
          question,
          generationExpectedCount: roundData.generationExpectedCount,
          generationCompletedCount: roundData.generationCompletedCount,
          ...((roundData.status === "results" || roundData.status === "complete") &&
          roundData.roastLines &&
          (isRoomMember || roundData.customPromptText === undefined)
            ? { roastLines: roundData.roastLines }
            : {}),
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
          displayName: user?.displayName ?? "Unknown",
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
          displayName: meta?.displayName ?? "Unknown",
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
      promptText: string;
      authorName?: string;
      authorIsBot?: boolean;
      voteCount: number;
      isWinner: boolean;
      isOwn: boolean;
    }> = [];

    if (round && (round.status === "voting" || round.status === "results")) {
      const prompts = await ctx.db
        .query("prompts")
        .withIndex("by_round", (q) => q.eq("roundId", round._id))
        .collect();

      const votes = await ctx.db
        .query("votes")
        .withIndex("by_round", (q) => q.eq("roundId", round._id))
        .collect();

      const voteCounts = new Map<string, number>();
      for (const vote of votes) {
        voteCounts.set(vote.imageId, (voteCounts.get(vote.imageId) || 0) + 1);
      }

      const maxVotes = Math.max(...voteCounts.values(), 0);

      images = await Promise.all(
        prompts.map(async (prompt) => {
          const generatedImages = await ctx.db
            .query("generatedImages")
            .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
            .collect();

          const authorMeta = playerMetaById.get(prompt.playerId);
          const authorName =
            round.status === "results"
              ? (authorMeta?.displayName ?? "Unknown")
              : undefined;
          const authorIsBot =
            round.status === "results" && authorMeta?.isBot ? true : undefined;

          return generatedImages.map((img) => ({
            _id: img._id,
            promptId: prompt._id,
            imageUrl: img.imageUrl,
            promptText: prompt.text,
            ...(authorName !== undefined ? { authorName } : {}),
            ...(authorIsBot !== undefined ? { authorIsBot } : {}),
            voteCount: round.status === "results" ? (voteCounts.get(img._id) ?? 0) : 0,
            isWinner:
              round.status === "results" &&
              (voteCounts.get(img._id) || 0) === maxVotes &&
              maxVotes > 0,
            isOwn: currentPlayer?._id === prompt.playerId,
          }));
        })
      ).then((results) => sortByImageId(results.flat()));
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

/**
 * Get complete match summary for Game Over screen and post-game recaps.
 */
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
        const displayName = user?.displayName ?? user?.username ?? "Unknown";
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

    // Scope rounds to the most recent match when a room has been replayed via playAgain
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
          if (img.error || !img.imageUrl) continue;
          totalImagesGenerated += 1;
          validEntries.push({
            imageId: img._id,
            imageUrl: img.imageUrl,
            promptText: prompt.text,
            authorName: meta?.displayName ?? "Unknown",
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
