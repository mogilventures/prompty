type StemShape = "clause" | "verb" | "action" | "gerund" | "bareNoun" | "noun";

const SPARKS: Record<StemShape, string[]> = {
  clause: [
    "the karaoke machine becomes self-aware",
    "grandma finds the group chat",
    "the pizza arrives by catapult",
    "a goose takes over the meeting",
    "the Wi-Fi goes out for nine seconds",
    "everyone realizes it was decaf",
  ],
  verb: [
    "parallel park a parade float",
    "assemble a bookshelf mid-tornado",
    "high-five an octopus",
    "return a mattress without a receipt",
    "win a staring contest with the moon",
    "smuggle soup into a movie theater",
  ],
  action: [
    "runs entirely on gravy",
    "apologizes to furniture",
    "only fears escalators",
    "narrates everyone's lunch",
    "solves crimes with interpretive dance",
    "never read the instructions",
  ],
  gerund: [
    "juggling flaming burritos",
    "wearing three trench coats",
    "pretending to understand jazz",
    "riding a shopping cart into battle",
    "whispering compliments to a cactus",
    "eating spaghetti with oven mitts",
  ],
  bareNoun: [
    "karaoke duet with a lobster",
    "family reunion on a trampoline",
    "bathtub with cup holders",
    "hat that gives bad advice",
    "sandwich with a law degree",
    "elevator full of geese",
  ],
  noun: [
    "a raccoon in a tiny tuxedo",
    "twelve jealous garden gnomes",
    "a haunted bowl of ramen",
    "a llama with a law degree",
    "an emotionally available toaster",
    "the world's smallest marching band",
  ],
};

const STEM_SHAPES: Array<[RegExp, StemShape]> = [
  [/\b(?:when|where|after|happens if)$/, "clause"],
  [/\b(?:while|caught|peacefully|barbecue by|everyone is|team is|only job is|confidence)$/, "gerund"],
  [/\b(?:trying|attempting|mech suit|used) to$|\b(?:could|must|helps people)$/, "verb"],
  [/\b(?:who|that|also)$/, "action"],
  [
    /\b(?:possible|awkward|futuristic|magical|useless|impossible|ultimate|wild|runaway|giant)$/,
    "bareNoun",
  ],
];

function getStemShape(question: string): StemShape {
  const stem = question.trim().toLowerCase().replace(/[.?!:…]+$/, "");
  return STEM_SHAPES.find(([pattern]) => pattern.test(stem))?.[1] ?? "noun";
}

export function getPromptSparks(question: string, page: number, count = 3): string[] {
  const pool = SPARKS[getStemShape(question)];
  return Array.from({ length: count }, (_, index) => pool[(page * count + index) % pool.length]);
}
