/**
 * Game State Module
 * Handles game state queries for the frontend.
 */
import { query } from "../_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";
import { countVotesPerImage } from "../lib/gameLogic";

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
        })
      ),
      players: v.array(
        v.object({
          _id: v.id("players"),
          displayName: v.string(),
          score: v.float64(),
          hasSubmitted: v.boolean(),
          hasVoted: v.boolean(),
        })
      ),
      images: v.array(
        v.object({
          _id: v.id("generatedImages"),
          promptId: v.id("prompts"),
          imageUrl: v.string(),
          promptText: v.string(),
          authorName: v.optional(v.string()),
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

    // Get current round
    let round:
      | {
          _id: Id<"rounds">;
          status: string;
          phaseEndTime: number | undefined;
          question: string;
          generationExpectedCount: number | undefined;
          generationCompletedCount: number | undefined;
        }
      | undefined = undefined;

    const currentRoundNum = room.currentRound;
    if (currentRoundNum) {
      // Use the latest round for this number so rematches in the same room stay collision-free
      const roundData = await ctx.db
        .query("rounds")
        .withIndex("by_room_and_number", (q) =>
          q.eq("roomId", args.roomId).eq("roundNumber", currentRoundNum)
        )
        .order("desc")
        .first();

      if (roundData) {
        const card = await ctx.db.get(roundData.questionCardId);
        round = {
          _id: roundData._id,
          status: roundData.status,
          phaseEndTime: roundData.phaseEndTime,
          question: card?.text ?? "Unknown question",
          generationExpectedCount: roundData.generationExpectedCount,
          generationCompletedCount: roundData.generationCompletedCount,
        };
      }
    }

    // Get players with submission/voting status
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .filter((q) => q.neq(q.field("status"), "kicked"))
      .collect();

    const playersWithInfo = await Promise.all(
      players.map(async (player) => {
        const user = await ctx.db.get(player.userId);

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
          displayName: user?.displayName ?? "Unknown",
          score: player.score,
          hasSubmitted,
          hasVoted,
        };
      })
    );

    // Get images with vote counts for current round
    let images: Array<{
      _id: Id<"generatedImages">;
      promptId: Id<"prompts">;
      imageUrl: string;
      promptText: string;
      authorName?: string;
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

      const playerNameById = new Map(
        playersWithInfo.map((p) => [p._id, p.displayName] as const)
      );

      // Count votes per image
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

          // Reveal author only in results so voting stays anonymous.
          const authorName =
            round.status === "results"
              ? (playerNameById.get(prompt.playerId) ?? "Unknown")
              : undefined;

          return generatedImages.map((img) => ({
            _id: img._id,
            promptId: prompt._id,
            imageUrl: img.imageUrl,
            promptText: prompt.text,
            ...(authorName !== undefined ? { authorName } : {}),
            voteCount: voteCounts.get(img._id) || 0,
            isWinner:
              round.status === "results" &&
              (voteCounts.get(img._id) || 0) === maxVotes &&
              maxVotes > 0,
            isOwn: currentPlayer?._id === prompt.playerId,
          }));
        })
      ).then((results) => results.flat());
    }

    // Get current player's prompt and vote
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
      roomId: v.id("rooms"),
      roomName: v.string(),
      roomCode: v.string(),
      status: v.string(),
      isHost: v.boolean(),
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

    const allPlayers = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const playerNameById = new Map<Id<"players">, string>();
    const resolvedPlayers = await Promise.all(
      allPlayers.map(async (player) => {
        const user = await ctx.db.get(player.userId);
        const displayName = user?.displayName ?? user?.username ?? "Unknown";
        playerNameById.set(player._id, displayName);
        return { player, displayName };
      })
    );

    const activePlayers = resolvedPlayers
      .filter(({ player }) => player.status !== "kicked")
      .sort((a, b) => {
        if (b.player.score !== a.player.score) {
          return b.player.score - a.player.score;
        }
        return a.player.joinedAt - b.player.joinedAt;
      });

    // Standard competition ranking (e.g. 1, 1, 3) so tied top scorers both rank #1
    const rankedPlayers: Array<{
      _id: Id<"players">;
      userId: Id<"users">;
      displayName: string;
      score: number;
      isHost: boolean;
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
        voteCount: number;
        roundNumber: number;
      }> = [];

      for (const { prompt, imgs } of promptImages) {
        for (const img of imgs) {
          if (img.error || !img.imageUrl) continue;
          totalImagesGenerated += 1;
          validEntries.push({
            imageId: img._id,
            imageUrl: img.imageUrl,
            promptText: prompt.text,
            authorName: playerNameById.get(prompt.playerId) ?? "Unknown",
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
        question: card?.text ?? "Unknown question",
        winners,
      });
    }

    return {
      roomId: room._id,
      roomName: room.name,
      roomCode: room.code,
      status: room.status,
      isHost,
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
