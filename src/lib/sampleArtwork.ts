export interface SampleArtworkItem {
  readonly id: string;
  readonly src: string;
  readonly ending: string;
  readonly heroEnding: string;
  readonly alt: string;
  readonly authorName: string;
  readonly baseVotes: number;
  readonly ground: string;
}

export const SAMPLE_ROUND_STEM = "A DMV license photo taken right after";
export const SAMPLE_ROUND_PROMPT = `${SAMPLE_ROUND_STEM}...`;

export const SAMPLE_ARTWORK: ReadonlyArray<SampleArtworkItem> = [
  {
    id: "raccoons-trench-coat",
    src: "/samples/sample-1.webp",
    ending: "swearing there's nobody else in the coat.",
    heroEnding: "adopting 17 raccoons.",
    alt: "Wide-eyed man at the DMV, his trench coat stuffed with raccoons",
    authorName: "Dana",
    baseVotes: 2,
    ground: "#3f8fd2",
  },
  {
    id: "bookshelf-step-4",
    src: "/samples/sample-2.webp",
    ending: "giving up on step 4.",
    heroEnding: "giving up on step 4.",
    alt: "Bewildered man at the DMV with an Allen wrench behind his ear holding an upside-down bookshelf manual",
    authorName: "Kev",
    baseVotes: 1,
    ground: "#c86d28",
  },
  {
    id: "barista-gremlin",
    src: "/samples/sample-3.webp",
    ending: 'answering to "Gremlin."',
    heroEnding: 'answering to "Gremlin."',
    alt: "Wide-eyed woman at the DMV holding a coffee cup labeled Gremlin",
    authorName: "Jess R.",
    baseVotes: 0,
    ground: "#788592",
  },
  {
    id: "golden-retriever-passed",
    src: "/samples/sample-4.webp",
    ending: "the dog passed and I didn't.",
    heroEnding: "the dog passed.",
    alt: "1987 driver license showing a dazed man next to a golden retriever in aviator sunglasses",
    authorName: "Big Tom",
    baseVotes: 1,
    ground: "#4a9569",
  },
];

export const TEAM_CAT_SAMPLE = {
  id: "team-cat",
  src: "/samples/team-cat.webp",
  alt: "Tabby cat in a paper builder hat surviving a Swedish bookshelf assembly at 2am",
} as const;

export function tallySampleRound(votedId: string | null) {
  const counted = SAMPLE_ARTWORK.map((item) => ({
    ...item,
    votes: item.baseVotes + (item.id === votedId ? 1 : 0),
  }));
  const totalVotes = counted.reduce((sum, { votes }) => sum + votes, 0);
  const maxVotes = Math.max(...counted.map(({ votes }) => votes));
  const entries = counted.map((entry) => ({
    ...entry,
    share: entry.votes / totalVotes,
    isWinner: entry.votes === maxVotes,
  }));
  const winners = entries.filter(({ isWinner }) => isWinner);

  const verdict =
    winners.length > 1
      ? "A tie. Now nobody's happy."
      : winners[0].id === votedId
        ? "Correct."
        : "The raccoons won. They usually do.";

  return { entries, verdict };
}
