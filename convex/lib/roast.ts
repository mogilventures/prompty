import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const roastLineValidator = v.object({
  imageId: v.optional(v.id("generatedImages")),
  line: v.string(),
  kind: v.union(v.literal("intro"), v.literal("reveal"), v.literal("winner")),
});

export type RoastLine = Infer<typeof roastLineValidator>;

export const roastAudioStatusValidator = v.union(
  v.literal("pending"),
  v.literal("ready"),
  v.literal("failed"),
  v.literal("unavailable"),
);

export type RoastAudioStatus = Infer<typeof roastAudioStatusValidator>;

export async function readRoast(
  ctx: QueryCtx,
  round: Doc<"rounds">,
): Promise<{
  roastLines?: RoastLine[];
  roastAudioUrl?: string;
  roastAudioStatus?: RoastAudioStatus;
}> {
  if (!round.roastLines) return {};
  const roastAudioUrl =
    round.roastAudioStorageId && (await ctx.storage.getUrl(round.roastAudioStorageId));
  return {
    roastLines: round.roastLines,
    roastAudioStatus: round.roastAudioStatus,
    ...(roastAudioUrl ? { roastAudioUrl } : {}),
  };
}

export type RoastOutcome = "single" | "tie" | "none";

export const MAX_LINE_LENGTH = 220;

export const SAFE_ROAST_LINE = "The crowd has spoken — this round was pure chaos!";

export const SAFE_NO_WINNER_LINE = "No winner this round — everyone loses equally!";

const BLOCKED_ANYWHERE =
  /f+u+c+k|s+h+i+t|b+i+t+c+h|c+u+n+t|n+i+g+g+(?:e+r|a+)|f+a+g+g+o+t|w+h+o+r+e|p+o+r+n|h+i+t+l+e+r|killyourself|https?:\/\/|www\./;

const BLOCKED_WORDS =
  /\b(?:ass|asses|asshole|arse|bastard|piss(?:ed)?|dick|cock|pussy|tits?|boobs?|penis|vagina|dildo|cum|jizz|wank(?:er)?|twat|slut|sex|sexy|sexual|nude|naked|horny|orgasm|rape[ds]?|raping|rapist|pedo|pedophile|molest(?:er|ed)?|incest|suicide|kys|fag|retard(?:ed)?|spic|chink|kike|gook|coon|dyke|tranny|wetback|paki|nazis?|kill yourself)\b/;

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

function joinSpacedLetters(text: string): string {
  return text.replace(/(?<=\b\w)[^\w]+(?=\w\b)/g, "");
}

export function isSafeLine(line: string): boolean {
  const plain = line.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "");
  const variants = [
    plain.toLowerCase().replace(/_/g, " ").replace(/[013457@$]/g, (char) => LEET[char]),
    plain.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[\d_]+/g, " "),
  ];
  return variants
    .map((text) => joinSpacedLetters(text).replace(/[\s_-]+/gu, " ").trim())
    .every((text) => !BLOCKED_ANYWHERE.test(text) && !BLOCKED_WORDS.test(text));
}

function winnerLabel(names: string[], shown: number): string {
  if (shown >= names.length) return names.join(" and ");
  const rest = names.length - shown;
  const others = `and ${rest} ${rest === 1 ? "other" : "others"}`;
  return shown === 1 ? `${names[0]} ${others}` : `${names.slice(0, shown).join(", ")}, ${others}`;
}

export function finalizeRoastLine(template: string, names: string[]): string {
  const winners = names.map((name) => name.trim()).filter(Boolean);
  if (winners.length === 0 && template.includes("{winner}")) return SAFE_NO_WINNER_LINE;

  let shown = winners.length;
  let line: string;
  do {
    line = template.split("{winner}").join(winnerLabel(winners, shown));
    shown--;
  } while (line.length > MAX_LINE_LENGTH && shown > 0);
  line = line.slice(0, MAX_LINE_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
  return isSafeLine(line) ? line : SAFE_ROAST_LINE;
}

const INTRO_LINES = [
  "The votes are in, and frankly, I have concerns about all of you.",
  "Drumroll please. Or just bang on the coffee table, I'm not picky.",
  "I've seen the ballots. Some friendships will not survive this.",
  "Art critics, sit down. The living room has spoken.",
  "Hold on to your snacks, it's judgment time.",
  "Another round of masterpieces that no museum will ever return our calls about.",
];

const NO_VOTES_INTRO_LINES = [
  "The ballot box is open, and there is a moth in it.",
  "I checked under the couch cushions for votes. I found a raisin.",
  "Well, this is awkward for everyone involved.",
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

export const ROAST_BANKS = [
  ...INTRO_LINES,
  ...NO_VOTES_INTRO_LINES,
  ...Object.values(WINNER_LINES).flat(),
];

export function cannedIntro(hasVotes: boolean): RoastLine {
  return { kind: "intro", line: pick(hasVotes ? INTRO_LINES : NO_VOTES_INTRO_LINES) };
}

export function fallbackWinnerLine(outcome: RoastOutcome): string {
  return pick(WINNER_LINES[outcome]);
}
