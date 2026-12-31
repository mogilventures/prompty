interface SummaryPlayer {
  _id: string;
  displayName: string;
  score: number;
  isBot?: boolean;
  rank: number;
}

interface SummaryRound {
  winners: Array<{
    promptText: string;
    authorName: string;
    authorIsBot?: boolean;
    voteCount: number;
  }>;
}

export interface Superlative {
  playerId: string;
  displayName: string;
  isBot: boolean;
  title: string;
  reason: string;
}

interface PlayerStats {
  peakVotes: number;
  roundsWon: number;
  longestPrompt: number;
}

const CONSOLATION_AWARDS: Array<{ title: string; reason: string }> = [
  { title: "Chaotic Neutral", reason: "Here for the mayhem, not the points" },
  { title: "Ahead of Their Time", reason: "Critics will come around eventually" },
  { title: "Misunderstood Genius", reason: "The gallery wasn't ready" },
  { title: "Art School Dropout", reason: "Rules were never the point" },
  { title: "Cult Classic", reason: "Beloved by a very select few" },
  { title: "Agent of Chaos", reason: "Made every round a little weirder" },
];

export function formatOrdinal(rank: number): string {
  if (rank === 1) return "1st";
  if (rank === 2) return "2nd";
  if (rank === 3) return "3rd";
  return `${rank}th`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function identity(name: string, isBot?: boolean): string {
  return JSON.stringify([name, isBot === true]);
}

function collectStats(
  players: SummaryPlayer[],
  rounds: SummaryRound[]
): Map<string, PlayerStats> {
  const playerIds = new Map<string, string[]>();
  for (const player of players) {
    const key = identity(player.displayName, player.isBot);
    playerIds.set(key, [...(playerIds.get(key) ?? []), player._id]);
  }

  const stats = new Map<string, PlayerStats>();
  for (const winner of rounds.flatMap((round) => round.winners)) {
    const matches = playerIds.get(identity(winner.authorName, winner.authorIsBot)) ?? [];
    if (matches.length !== 1) continue;
    const current = stats.get(matches[0]) ?? { peakVotes: 0, roundsWon: 0, longestPrompt: 0 };
    stats.set(matches[0], {
      peakVotes: Math.max(current.peakVotes, winner.voteCount),
      roundsWon: current.roundsWon + 1,
      longestPrompt: Math.max(current.longestPrompt, winner.promptText.length),
    });
  }
  return stats;
}

const LEADER_AWARDS: Array<{
  title: string;
  metric: keyof PlayerStats;
  reason: (value: number) => string;
}> = [
  {
    title: "Most Unhinged",
    metric: "peakVotes",
    reason: (value) => `${plural(value, "vote")} for a single masterpiece`,
  },
  {
    title: "Crowd Favorite",
    metric: "roundsWon",
    reason: (value) => `Won ${plural(value, "round")}`,
  },
  {
    title: "Bravest Prompt",
    metric: "longestPrompt",
    reason: (value) => `Longest winning prompt at ${value} characters`,
  },
];

export function getSuperlatives(
  players: SummaryPlayer[],
  rounds: SummaryRound[]
): Superlative[] {
  const stats = collectStats(players, rounds);
  const awards = new Map<string, { title: string; reason: string }>();

  for (const { title, metric, reason } of LEADER_AWARDS) {
    const best = Math.max(0, ...[...stats.values()].map((entry) => entry[metric]));
    const leader = players.find(
      (player) => !awards.has(player._id) && best > 0 && stats.get(player._id)?.[metric] === best
    );
    if (leader) awards.set(leader._id, { title, reason: reason(best) });
  }

  let consolationIndex = 0;
  return players.map((player) => {
    const award =
      awards.get(player._id) ??
      (player.rank <= 3 && player.score > 0
        ? {
            title: "Podium Legend",
            reason: `Finished ${formatOrdinal(player.rank)} with ${player.score} pts`,
          }
        : CONSOLATION_AWARDS[consolationIndex++ % CONSOLATION_AWARDS.length]);
    return {
      playerId: player._id,
      displayName: player.displayName,
      isBot: player.isBot === true,
      ...award,
    };
  });
}
