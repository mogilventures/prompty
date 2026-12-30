import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const ALL_IMAGES_FAILED_MESSAGE =
  "None of this round's images could be generated, so there's nothing to vote on.";

export const NO_PROMPTS_MESSAGE =
  "Nobody submitted a prompt in time, so there's nothing to vote on.";

export function isValidVotableImage(image: {
  error?: string;
  imageUrl: string;
}): boolean {
  return (
    !image.error &&
    image.imageUrl.length > 0 &&
    !image.imageUrl.startsWith("/placeholder.svg")
  );
}

export function getPlayerDisplayName(
  user: Pick<Doc<"users">, "displayName" | "username"> | null | undefined
): string {
  return user?.displayName?.trim() || user?.username?.trim() || "Guest";
}

export interface Player {
  _id: Id<"players">;
  roomId: Id<"rooms">;
  userId: Id<"users">;
  status: "connected" | "disconnected" | "kicked";
  isHost: boolean;
  score: number;
}

export interface Prompt {
  _id: Id<"prompts">;
  roundId: Id<"rounds">;
  playerId: Id<"players">;
  text: string;
  submittedAt: number;
}

export interface GeneratedImage {
  _id: Id<"generatedImages">;
  promptId: Id<"prompts">;
  imageUrl: string;
  generatedAt: number;
  error?: string;
}

export interface Vote {
  _id: Id<"votes">;
  roundId: Id<"rounds">;
  voterId: Id<"players">;
  imageId: Id<"generatedImages">;
  submittedAt: number;
}

export interface VotingEligibility {
  playerId: Id<"players">;
  isEligible: boolean;
  reason: string;
}

export interface ScoreResult {
  playerId: Id<"players">;
  pointsAwarded: number;
  reason: "winner" | "winner_tie" | "participation";
}

export function calculateVotingEligibility(
  connectedPlayers: Pick<Player, "_id" | "status">[],
  prompts: Pick<Prompt, "playerId">[]
): VotingEligibility[] {
  const results: VotingEligibility[] = [];

  for (const player of connectedPlayers) {
    if (player.status !== "connected") {
      results.push({
        playerId: player._id,
        isEligible: false,
        reason: "Player is not connected",
      });
      continue;
    }

    const playerSubmittedPrompt = prompts.some(p => p.playerId === player._id);

    const hasOtherPlayersImages = prompts.some(p => p.playerId !== player._id);

    if (hasOtherPlayersImages) {
      results.push({
        playerId: player._id,
        isEligible: true,
        reason: "Can vote on other players' images",
      });
    } else if (!playerSubmittedPrompt) {
      results.push({
        playerId: player._id,
        isEligible: true,
        reason: "Did not submit prompt, can vote on all images",
      });
    } else {
      results.push({
        playerId: player._id,
        isEligible: false,
        reason: "Only own image available",
      });
    }
  }

  return results;
}

export function haveAllEligiblePlayersVoted(
  eligibility: VotingEligibility[],
  votes: Pick<Vote, "voterId">[]
): boolean {
  const votedPlayerIds = new Set(votes.map(v => v.voterId));
  const eligiblePlayers = eligibility.filter(e => e.isEligible);

  if (eligiblePlayers.length === 0) {
    return false;
  }

  return eligiblePlayers.every(e => votedPlayerIds.has(e.playerId));
}

export function sortByImageId<T extends { _id: Id<"generatedImages"> }>(images: T[]): T[] {
  return [...images].sort((a, b) => a._id.localeCompare(b._id));
}

export function countVotesPerImage(
  votes: Pick<Vote, "imageId">[]
): Map<Id<"generatedImages">, number> {
  const voteCounts = new Map<Id<"generatedImages">, number>();

  for (const vote of votes) {
    const count = voteCounts.get(vote.imageId) || 0;
    voteCounts.set(vote.imageId, count + 1);
  }

  return voteCounts;
}

export async function countValidVotesPerImage(
  ctx: Pick<QueryCtx, "db">,
  votes: Pick<Vote, "imageId">[]
): Promise<Map<Id<"generatedImages">, number>> {
  const voteCounts = countVotesPerImage(votes);
  for (const imageId of [...voteCounts.keys()]) {
    const image = await ctx.db.get(imageId);
    if (!image || !isValidVotableImage(image)) {
      voteCounts.delete(imageId);
    }
  }
  return voteCounts;
}

export function findWinningImages(
  voteCounts: Map<Id<"generatedImages">, number>
): Id<"generatedImages">[] {
  if (voteCounts.size === 0) {
    return [];
  }

  const maxVotes = Math.max(...voteCounts.values());
  if (maxVotes === 0) {
    return [];
  }

  const winners: Id<"generatedImages">[] = [];
  for (const [imageId, count] of voteCounts.entries()) {
    if (count === maxVotes) {
      winners.push(imageId);
    }
  }

  return winners;
}

export function calculateRoundScores(
  votes: Vote[],
  images: GeneratedImage[],
  prompts: Prompt[],
  config: { pointsPerWin: number; pointsPerVote: number }
): ScoreResult[] {
  const results: ScoreResult[] = [];

  const voteCounts = countVotesPerImage(votes);

  const winningImageIds = findWinningImages(voteCounts);

  if (winningImageIds.length > 0) {
    const pointsPerWinner = Math.floor(config.pointsPerWin / winningImageIds.length);

    for (const imageId of winningImageIds) {
      const image = images.find(i => i._id === imageId);
      if (!image) continue;

      const prompt = prompts.find(p => p._id === image.promptId);
      if (!prompt) continue;

      results.push({
        playerId: prompt.playerId,
        pointsAwarded: pointsPerWinner,
        reason: winningImageIds.length > 1 ? "winner_tie" : "winner",
      });
    }
  }

  const voterPlayerIds = new Set<Id<"players">>();
  for (const vote of votes) {
    if (!voterPlayerIds.has(vote.voterId)) {
      voterPlayerIds.add(vote.voterId);
      results.push({
        playerId: vote.voterId,
        pointsAwarded: config.pointsPerVote,
        reason: "participation",
      });
    }
  }

  return results;
}

export function shouldTriggerEarlyPromptTransition(
  connectedPlayers: Pick<Player, "_id" | "status">[],
  prompts: Pick<Prompt, "playerId">[]
): boolean {
  const connectedPlayerIds = connectedPlayers
    .filter(p => p.status === "connected")
    .map(p => p._id);

  if (connectedPlayerIds.length === 0) {
    return false;
  }

  const submittedPlayerIds = new Set(prompts.map(p => p.playerId));

  return connectedPlayerIds.every(id => submittedPlayerIds.has(id));
}

export function shouldTriggerEarlyVotingTransition(
  connectedPlayers: Pick<Player, "_id" | "status">[],
  prompts: Pick<Prompt, "playerId">[],
  votes: Pick<Vote, "voterId">[]
): boolean {
  const eligibility = calculateVotingEligibility(connectedPlayers, prompts);
  return haveAllEligiblePlayersVoted(eligibility, votes);
}

export function validateVote(
  voterId: Id<"players">,
  imageId: Id<"generatedImages">,
  images: GeneratedImage[],
  prompts: Prompt[]
): { valid: boolean; error?: string } {
  const image = images.find(i => i._id === imageId);
  if (!image) {
    return { valid: false, error: "Image not found" };
  }

  const prompt = prompts.find(p => p._id === image.promptId);
  if (!prompt) {
    return { valid: false, error: "Prompt not found for image" };
  }

  if (prompt.playerId === voterId) {
    return { valid: false, error: "Cannot vote for your own image" };
  }

  return { valid: true };
}
