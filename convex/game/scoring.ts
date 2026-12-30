import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { v } from "convex/values";
import { GAME_CONFIG } from "../lib/constants";
import type { Doc, Id } from "../_generated/dataModel";
import { gameLog } from "../lib/logger";
import {
  countValidVotesPerImage,
  countVotesPerImage,
  findWinningImages,
  getPlayerDisplayName,
  isValidVotableImage,
} from "../lib/gameLogic";
import { PRIVATE_CUSTOM_PROMPT_PLACEHOLDER } from "./state";

const log = gameLog.scoring;

export interface PublicRecapSnapshot {
  roomName: string;
  isPrivate: boolean;
  roomCode?: string;
  isSolo: boolean;
  startedAt?: number;
  finishedAt?: number;
  totalRounds: number;
  roundsPlayed: number;
  totalImagesGenerated: number;
  promptPackCategories: string[];
  sampleQuestion?: string;
  winner?: {
    displayName: string;
    score: number;
    isBot: boolean;
  };
  podium: Array<{
    displayName: string;
    score: number;
    rank: number;
    isBot: boolean;
  }>;
  roundHighlights: Array<{
    roundNumber: number;
    question: string;
    winners: Array<{
      imageId: Id<"generatedImages">;
      imageUrl: string;
      promptText: string;
      authorName: string;
      authorIsBot: boolean;
      voteCount: number;
      roundNumber: number;
    }>;
  }>;
  createdAt: number;
}

export async function buildPublicRecapSnapshot(
  ctx: QueryCtx | MutationCtx,
  room: Doc<"rooms">,
  createdAt: number
): Promise<PublicRecapSnapshot> {
  const allPlayers = await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
    .collect();

  const playerMetaById = new Map<
    Id<"players">,
    { displayName: string; isBot: boolean }
  >();

  const resolvedPlayers = await Promise.all(
    allPlayers.map(async (player) => {
      const user = await ctx.db.get(player.userId);
      const displayName = getPlayerDisplayName(user);
      const isBot = player.isBot === true;
      playerMetaById.set(player._id, { displayName, isBot });
      return { player, displayName, isBot };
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

  const podium: Array<{
    displayName: string;
    score: number;
    rank: number;
    isBot: boolean;
  }> = [];

  for (let i = 0; i < activePlayers.length; i++) {
    const { player, displayName, isBot } = activePlayers[i];
    const prev = podium[i - 1];
    const rank = prev && prev.score === player.score ? prev.rank : i + 1;
    podium.push({
      displayName,
      score: player.score,
      rank,
      isBot,
    });
  }

  const allRounds = await ctx.db
    .query("rounds")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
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
  const roundHighlights: PublicRecapSnapshot["roundHighlights"] = [];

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
      authorIsBot: boolean;
      voteCount: number;
      roundNumber: number;
    }> = [];

    for (const { prompt, imgs } of promptImages) {
      const meta = playerMetaById.get(prompt.playerId);
      for (const img of imgs) {
        if (!isValidVotableImage(img)) {
          continue;
        }
        totalImagesGenerated += 1;
        validEntries.push({
          imageId: img._id,
          imageUrl: img.imageUrl,
          promptText: prompt.text,
          authorName: meta?.displayName ?? "Guest",
          authorIsBot: meta?.isBot ?? false,
          voteCount: voteCounts.get(img._id) ?? 0,
          roundNumber: round.roundNumber,
        });
      }
    }

    const maxVotes = validEntries.reduce(
      (max, entry) => Math.max(max, entry.voteCount),
      0
    );
    const winners =
      maxVotes > 0
        ? validEntries.filter((entry) => entry.voteCount === maxVotes)
        : [];

    roundHighlights.push({
      roundNumber: round.roundNumber,
      question:
        round.customPromptText !== undefined
          ? PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
          : (card?.text ?? "Round Prompt"),
      winners,
    });
  }

  const sampleQuestion = roundHighlights.find(
    ({ question }) => question !== PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
  )?.question;
  const topPlayer = podium[0];
  const winner =
    topPlayer && topPlayer.score > 0
      ? {
          displayName: topPlayer.displayName,
          score: topPlayer.score,
          isBot: topPlayer.isBot,
        }
      : undefined;
  const isPrivate = room.settings.isPrivate === true;

  return {
    roomName: room.name,
    isPrivate,
    ...(!isPrivate ? { roomCode: room.code } : {}),
    isSolo: room.isSolo === true,
    ...(room.startedAt !== undefined ? { startedAt: room.startedAt } : {}),
    ...(room.finishedAt !== undefined ? { finishedAt: room.finishedAt } : {}),
    totalRounds: room.settings.roundsPerGame,
    roundsPlayed: orderedRounds.length,
    totalImagesGenerated,
    promptPackCategories: room.settings.categories ?? [],
    ...(sampleQuestion !== undefined ? { sampleQuestion } : {}),
    ...(winner !== undefined ? { winner } : {}),
    podium,
    roundHighlights,
    createdAt,
  };
}

export const calculateScores = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round) return null;

    const votes = await ctx.db
      .query("votes")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    const voteCounts = await countValidVotesPerImage(ctx, votes);
    const winningImageIds = findWinningImages(voteCounts);

    if (winningImageIds.length === 0) {
      log.info("no_votes_cast", { roundId: args.roundId });
      return null;
    }

    log.info("winners_found", {
      roundId: args.roundId,
      winnerCount: winningImageIds.length,
    });

    const pointsPerWinner = Math.floor(GAME_CONFIG.POINTS_PER_WIN / winningImageIds.length);
    for (const imageId of winningImageIds) {
      const image = await ctx.db.get(imageId);
      if (!image) continue;

      const prompt = await ctx.db.get(image.promptId);
      if (!prompt) continue;

      const player = await ctx.db.get(prompt.playerId);
      if (!player) continue;

      await ctx.db.patch(player._id, {
        score: player.score + pointsPerWinner,
      });
      log.info("winner_points_awarded", {
        playerId: player._id,
        points: pointsPerWinner,
      });
    }

    const awardedVoterIds = new Set<Id<"players">>();
    for (const vote of votes) {
      if (awardedVoterIds.has(vote.voterId)) continue;
      awardedVoterIds.add(vote.voterId);

      const voter = await ctx.db.get(vote.voterId);
      if (voter) {
        await ctx.db.patch(vote.voterId, {
          score: voter.score + GAME_CONFIG.POINTS_PER_VOTE,
        });
        log.debug("participation_points_awarded", {
          playerId: vote.voterId,
          points: GAME_CONFIG.POINTS_PER_VOTE,
        });
      }
    }

    return null;
  },
});

export interface PublicGameRecapResult extends PublicRecapSnapshot {
  recapId?: Id<"gameRecaps">;
}

function formatStoredRecap(doc: Doc<"gameRecaps">): PublicGameRecapResult {
  return {
    recapId: doc._id,
    roomName: doc.roomName,
    isPrivate: doc.isPrivate,
    ...(!doc.isPrivate && doc.roomCode ? { roomCode: doc.roomCode } : {}),
    isSolo: doc.isSolo,
    ...(doc.startedAt !== undefined ? { startedAt: doc.startedAt } : {}),
    ...(doc.finishedAt !== undefined ? { finishedAt: doc.finishedAt } : {}),
    totalRounds: doc.totalRounds,
    roundsPlayed: doc.roundsPlayed,
    totalImagesGenerated: doc.totalImagesGenerated,
    promptPackCategories: doc.promptPackCategories,
    ...(doc.sampleQuestion !== undefined
      ? { sampleQuestion: doc.sampleQuestion }
      : {}),
    ...(doc.winner !== undefined ? { winner: doc.winner } : {}),
    podium: doc.podium,
    roundHighlights: doc.roundHighlights,
    createdAt: doc.createdAt,
  };
}

export const getPublicGameRecap = query({
  args: {
    recapId: v.optional(v.string()),
    roomId: v.optional(v.string()),
  },
  returns: v.union(
    v.null(),
    v.object({
      recapId: v.optional(v.id("gameRecaps")),
      roomName: v.string(),
      isPrivate: v.boolean(),
      roomCode: v.optional(v.string()),
      isSolo: v.boolean(),
      startedAt: v.optional(v.float64()),
      finishedAt: v.optional(v.float64()),
      totalRounds: v.float64(),
      roundsPlayed: v.float64(),
      totalImagesGenerated: v.float64(),
      promptPackCategories: v.array(v.string()),
      sampleQuestion: v.optional(v.string()),
      winner: v.optional(
        v.object({
          displayName: v.string(),
          score: v.float64(),
          isBot: v.boolean(),
        })
      ),
      podium: v.array(
        v.object({
          displayName: v.string(),
          score: v.float64(),
          rank: v.float64(),
          isBot: v.boolean(),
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
              authorIsBot: v.boolean(),
              voteCount: v.float64(),
              roundNumber: v.float64(),
            })
          ),
        })
      ),
      createdAt: v.float64(),
    })
  ),
  handler: async (ctx, args): Promise<PublicGameRecapResult | null> => {
    const lookupId = args.recapId ?? args.roomId;
    if (!lookupId) {
      return null;
    }

    const normalizedRecapId = ctx.db.normalizeId("gameRecaps", lookupId);
    if (normalizedRecapId) {
      const snapshot = await ctx.db.get(normalizedRecapId);
      if (snapshot) {
        return formatStoredRecap(snapshot);
      }
      return null;
    }

    const normalizedRoomId = ctx.db.normalizeId("rooms", lookupId);
    if (!normalizedRoomId) {
      return null;
    }

    const latestSnapshot = await ctx.db
      .query("gameRecaps")
      .withIndex("by_room", (q) => q.eq("roomId", normalizedRoomId))
      .order("desc")
      .first();

    if (latestSnapshot) {
      return formatStoredRecap(latestSnapshot);
    }

    const room = await ctx.db.get(normalizedRoomId);
    if (!room || room.status !== "finished") {
      return null;
    }

    return await buildPublicRecapSnapshot(
      ctx,
      room,
      room.finishedAt ?? room._creationTime
    );
  },
});

export const getGeneratedImageStorageId = internalQuery({
  args: {
    imageId: v.id("generatedImages"),
  },
  returns: v.union(v.id("_storage"), v.null()),
  handler: async (ctx, args) => {
    const img = await ctx.db.get(args.imageId);
    return img?.storageId ?? null;
  },
});
