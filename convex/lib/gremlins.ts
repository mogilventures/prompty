export const SOLO_MAX_ROUNDS = 2;
export const SOLO_MIN_BOTS = 2;
export const SOLO_MAX_BOTS = 3;
export const SOLO_DEFAULT_BOT_COUNT = 3;
export const SOLO_DEFAULT_PLAYER_NAME = "Solo Player";
export const SOLO_DEFAULT_TIME_PER_ROUND = 75;

export const GREMLIN_PERSONA_IDS = [
  "literal-larry",
  "chaos-gremlin",
  "corporate-chad",
] as const;

export type GremlinPersonaId = (typeof GREMLIN_PERSONA_IDS)[number];

export interface GremlinPersona {
  readonly id: GremlinPersonaId;
  readonly name: string;
  readonly username: string;
  readonly badgeLabel: string;
  readonly tagline: string;
}

export const GREMLIN_PERSONAS: ReadonlyArray<GremlinPersona> = [
  {
    id: "literal-larry",
    name: "Literal Larry",
    username: "gremlin_literal_larry",
    badgeLabel: "BOT · GREMLIN",
    tagline: "Interprets every card with painfully literal precision",
  },
  {
    id: "chaos-gremlin",
    name: "Chaos Gremlin",
    username: "gremlin_chaos_gremlin",
    badgeLabel: "BOT · GREMLIN",
    tagline: "Adds raccoons, glitter cannons, and questionable physics",
  },
  {
    id: "corporate-chad",
    name: "Corporate Chad",
    username: "gremlin_corporate_chad",
    badgeLabel: "BOT · GREMLIN",
    tagline: "Turns every prompt into a Q4 synergy slide deck",
  },
] as const;

const PERSONA_BY_ID: ReadonlyMap<string, GremlinPersona> = new Map(
  GREMLIN_PERSONAS.map((persona) => [persona.id, persona] as const)
);

export function isGremlinPersonaId(value: string): value is GremlinPersonaId {
  return PERSONA_BY_ID.has(value);
}

export function getGremlinPersona(personaId?: string): GremlinPersona {
  if (personaId && PERSONA_BY_ID.has(personaId)) {
    return PERSONA_BY_ID.get(personaId)!;
  }
  return GREMLIN_PERSONAS[0];
}

export function clampSoloBotCount(botCount?: number): number {
  if (botCount === undefined || !Number.isFinite(botCount)) {
    return SOLO_DEFAULT_BOT_COUNT;
  }
  return Math.min(SOLO_MAX_BOTS, Math.max(SOLO_MIN_BOTS, Math.floor(botCount)));
}

export function selectGremlinPersonas(botCount?: number): ReadonlyArray<GremlinPersona> {
  const count = clampSoloBotCount(botCount);
  return GREMLIN_PERSONAS.slice(0, count);
}

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function extractQuestionTopic(questionText: string): string {
  const cleaned = questionText
    .replace(/\s+/g, " ")
    .replace(/[?.!]+$/g, "")
    .trim();
  if (!cleaned) {
    return "this exact prompt";
  }
  if (cleaned.length <= 72) {
    return cleaned.toLowerCase();
  }
  return cleaned.slice(0, 69).trimEnd().toLowerCase();
}

function clampPromptLength(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, " ").trim();
  if (normalized.length <= 190) {
    return normalized;
  }
  return `${normalized.slice(0, 187).trimEnd()}...`;
}

const LITERAL_LARRY_TEMPLATES: ReadonlyArray<(topic: string) => string> = [
  (topic) =>
    `An overly detailed museum diagram politely explaining "${topic}" with labeled arrows and beige carpet`,
  (topic) =>
    `A calm stock photo of "${topic}" taken under fluorescent office lights with zero irony`,
  (topic) =>
    `A step-by-step instructional poster titled "${topic}" featuring a man in khaki shorts pointing at a clipboard`,
  (topic) =>
    `A hyper-realistic encyclopedia illustration of "${topic}" with a small brass nameplate underneath`,
];

const CHAOS_GREMLIN_TEMPLATES: ReadonlyArray<(topic: string) => string> = [
  (topic) =>
    `Three caffeinated raccoons reenacting "${topic}" inside a glowing disco laundromat at 3am`,
  (topic) =>
    `A dramatic oil painting of "${topic}" interrupted by a skateboard-riding goose wearing sunglasses`,
  (topic) =>
    `A neon 90s arcade boss battle version of "${topic}" with flying cheese puffs and laser confetti`,
  (topic) =>
    `A miniature Godzilla politely attempting "${topic}" while tiny pigeons cheer with foam fingers`,
];

const CORPORATE_CHAD_TEMPLATES: ReadonlyArray<(topic: string) => string> = [
  (topic) =>
    `A sleek glass boardroom pitching "${topic}" on a glowing Q4 synergy hockey-stick chart with oat milk lattes`,
  (topic) =>
    `A LinkedIn thought-leader keynote slide about "${topic}" with a golden retriever wearing a Patagonia vest`,
  (topic) =>
    `A startup founder in a turtleneck unveiling "${topic}" as a disruptive AI-powered subscription box`,
  (topic) =>
    `An intense quarterly KPI dashboard tracking "${topic}" beside an artisanal whiteboard full of sticky notes`,
];

const TEMPLATES_BY_PERSONA: Record<
  GremlinPersonaId,
  ReadonlyArray<(topic: string) => string>
> = {
  "literal-larry": LITERAL_LARRY_TEMPLATES,
  "chaos-gremlin": CHAOS_GREMLIN_TEMPLATES,
  "corporate-chad": CORPORATE_CHAD_TEMPLATES,
};

export function generateGremlinPrompt(
  personaId: GremlinPersonaId,
  questionText: string,
  seed: number | string = 1
): string {
  const topic = extractQuestionTopic(questionText);
  const templates = TEMPLATES_BY_PERSONA[personaId];
  const hash = stableHash(`${personaId}|${topic}|${seed}`);
  const template = templates[hash % templates.length];
  return clampPromptLength(template(topic));
}

export interface GremlinVoteCandidate<TId extends string = string> {
  readonly imageId: TId;
  readonly authorPlayerId: string;
  readonly promptText: string;
}

export function selectGremlinVoteImageId<TId extends string>(options: {
  readonly botPlayerId: string;
  readonly personaId: GremlinPersonaId;
  readonly roundSeed: number | string;
  readonly candidates: ReadonlyArray<GremlinVoteCandidate<TId>>;
}): TId | null {
  const eligible = options.candidates.filter(
    (candidate) => candidate.authorPlayerId !== options.botPlayerId
  );

  if (eligible.length === 0) {
    return null;
  }

  let bestCandidate = eligible[0];
  let bestScore = -1;

  for (const candidate of eligible) {
    const tieBreaker =
      stableHash(
        `${options.botPlayerId}|${options.personaId}|${options.roundSeed}|${candidate.imageId}`
      ) % 1000;

    let styleBonus = 0;
    const lower = candidate.promptText.toLowerCase();
    if (options.personaId === "literal-larry") {
      styleBonus = Math.min(200, candidate.promptText.length * 2);
    } else if (options.personaId === "chaos-gremlin") {
      styleBonus =
        lower.includes("raccoon") ||
        lower.includes("laser") ||
        lower.includes("chaos") ||
        lower.includes("explode") ||
        lower.includes("dragon")
          ? 220
          : 80;
    } else if (options.personaId === "corporate-chad") {
      styleBonus =
        lower.includes("synergy") ||
        lower.includes("meeting") ||
        lower.includes("office") ||
        lower.includes("boss") ||
        lower.includes("chart")
          ? 220
          : 80;
    }

    const totalScore = tieBreaker + styleBonus;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestCandidate = candidate;
    }
  }

  return bestCandidate.imageId;
}
