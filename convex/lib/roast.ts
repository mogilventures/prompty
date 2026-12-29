import { v, type Infer } from "convex/values";

export const roastLineValidator = v.object({
  imageId: v.optional(v.id("generatedImages")),
  line: v.string(),
  kind: v.union(v.literal("intro"), v.literal("reveal"), v.literal("winner")),
});

export type RoastLine = Infer<typeof roastLineValidator>;

export type RoastOutcome = "single" | "tie" | "none";

const INTRO_LINES = [
  "The votes are in, and frankly, I have concerns about all of you.",
  "Drumroll please. Or just bang on the coffee table, I'm not picky.",
  "I've seen the ballots. Some friendships will not survive this.",
  "Art critics, sit down. The living room has spoken.",
  "Hold on to your snacks, it's judgment time.",
  "Another round of masterpieces that no museum will ever return our calls about.",
];

const WINNER_LINES: Record<RoastOutcome, string[]> = {
  single: [
    "{winner} takes it! Somewhere, an art teacher just felt a chill.",
    "Give it up for {winner}, who clearly had way too much time to think about this.",
    "{winner} wins! Please don't let it change you. It already has, hasn't it?",
    "The crown goes to {winner}. The therapy bill goes to everyone else.",
    "{winner} cooked. Nobody is sure what, but it's definitely cooked.",
    "Victory for {winner}! Your browser history must be fascinating.",
  ],
  tie: [
    "It's a tie! {winner}, you'll have to share the glory and the shame.",
    "{winner} tie for first. Great minds think alike, and so do yours.",
    "A dead heat between {winner}. Settle it outside. Politely.",
  ],
  none: [
    "Zero votes. Not one. I've seen warmer reactions at a tax seminar.",
    "Nobody voted. Bold strategy from a room full of critics.",
    "No winner this round. Everyone loses equally, how democratic.",
  ],
};

function pick(lines: string[]): string {
  return lines[Math.floor(Math.random() * lines.length)];
}

export function fallbackRoast(outcome: RoastOutcome): { intro: string; winner: string } {
  return { intro: pick(INTRO_LINES), winner: pick(WINNER_LINES[outcome]) };
}
