export interface SampleArtworkItem {
  readonly id: string;
  readonly src: string;
  readonly caption: string;
  readonly alt: string;
  readonly authorName: string;
  readonly isBot: boolean;
  readonly baseVotes: number;
}

export const SAMPLE_ROUND_PROMPT = "A DMV license photo taken right after...";

export const SAMPLE_ARTWORK: ReadonlyArray<SampleArtworkItem> = [
  {
    id: "raccoons-trench-coat",
    src: "/samples/sample-1.webp",
    caption: "...accidentally adopting 17 raccoons in a trench coat",
    alt: "DMV license photo taken right after accidentally adopting 17 raccoons in a trench coat",
    authorName: "Chaotic Capybara",
    isBot: false,
    baseVotes: 29,
  },
  {
    id: "ikea-bookshelf-2am",
    src: "/samples/sample-2.webp",
    caption: "...surviving a rogue Swedish bookshelf assembly at 2am",
    alt: "Tabby cat in a paper builder hat surviving a rogue Swedish bookshelf assembly at 2am",
    authorName: "Disco Raccoon",
    isBot: true,
    baseVotes: 22,
  },
  {
    id: "barista-gremlin",
    src: "/samples/sample-3.webp",
    caption: "...realizing the barista wrote your name as Gremlin",
    alt: "DMV license photo taken right after realizing the barista wrote your name as Gremlin",
    authorName: "Tactical Pigeon",
    isBot: true,
    baseVotes: 16,
  },
  {
    id: "golden-retriever-staring",
    src: "/samples/sample-4.webp",
    caption: "...losing a staring contest to a golden retriever in sunglasses",
    alt: "DMV license photo taken right after losing a staring contest to a golden retriever in sunglasses",
    authorName: "Unhinged Otter",
    isBot: true,
    baseVotes: 19,
  },
];
