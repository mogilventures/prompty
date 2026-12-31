/**
 * Shared Prompt Pack definitions, validation, and card filtering.
 * Pure TypeScript module shared between Convex backend functions and the React UI.
 */

export const PROMPT_PACK_CATEGORIES = [
  "funny",
  "creative",
  "absurd",
  "work_safe",
  "action",
  "object",
] as const;

export type PromptPackCategory = (typeof PROMPT_PACK_CATEGORIES)[number];

export const DEFAULT_ROOM_CATEGORIES: ReadonlyArray<PromptPackCategory> = [
  "funny",
  "absurd",
];

export interface PromptPackMetadata {
  readonly id: PromptPackCategory;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly cardCount: number;
}

export const PROMPT_PACKS: ReadonlyArray<PromptPackMetadata> = [
  {
    id: "funny",
    label: "Funny",
    shortLabel: "Funny",
    description: "Awkward moments, reactions & everyday comedy",
    cardCount: 36,
  },
  {
    id: "creative",
    label: "Creative",
    shortLabel: "Creative",
    description: "Fantasy worlds, creatures & bold art styles",
    cardCount: 36,
  },
  {
    id: "absurd",
    label: "Absurd",
    shortLabel: "Absurd",
    description: "Surreal mashups & hilariously unhinged setups",
    cardCount: 36,
  },
  {
    id: "work_safe",
    label: "Work-Safe",
    shortLabel: "Work-Safe",
    description: "Office humor & friendly team icebreakers",
    cardCount: 36,
  },
  {
    id: "action",
    label: "Action",
    shortLabel: "Action",
    description: "High-energy chases, showdowns & epic stunts",
    cardCount: 36,
  },
  {
    id: "object",
    label: "Objects",
    shortLabel: "Objects",
    description: "Cursed inventions, relics & bizarre products",
    cardCount: 36,
  },
] as const;

export interface PromptPackPreset {
  readonly id: "all" | "work_safe" | "unhinged";
  readonly label: string;
  readonly description: string;
  readonly categories: ReadonlyArray<PromptPackCategory>;
}

export const PROMPT_PACK_PRESETS: ReadonlyArray<PromptPackPreset> = [
  {
    id: "all",
    label: "All Mix",
    description: "Every pack shuffled together (216 prompts)",
    categories: [],
  },
  {
    id: "work_safe",
    label: "Work-Safe Icebreaker",
    description: "Team-friendly office & icebreaker prompts",
    categories: ["work_safe"],
  },
  {
    id: "unhinged",
    label: "Unhinged Party",
    description: "Funny, absurd & chaotic action prompts",
    categories: ["funny", "absurd", "action"],
  },
] as const;

const VALID_CATEGORY_SET: ReadonlySet<string> = new Set(PROMPT_PACK_CATEGORIES);

export function isValidPromptPackCategory(value: string): value is PromptPackCategory {
  return VALID_CATEGORY_SET.has(value);
}

export type ParsePromptPackCategoriesResult =
  | { readonly ok: true; readonly categories: Array<PromptPackCategory> }
  | { readonly ok: false; readonly invalidCategories: Array<string> };

/**
 * Validate and deduplicate a list of category strings.
 * An empty list is valid and means "All Packs".
 */
export function parsePromptPackCategories(
  input: ReadonlyArray<string>
): ParsePromptPackCategoriesResult {
  const seen = new Set<PromptPackCategory>();
  const valid: Array<PromptPackCategory> = [];
  const invalid: Array<string> = [];

  for (const raw of input) {
    if (isValidPromptPackCategory(raw)) {
      if (!seen.has(raw)) {
        seen.add(raw);
        valid.push(raw);
      }
    } else {
      invalid.push(raw);
    }
  }

  if (invalid.length > 0) {
    return { ok: false, invalidCategories: invalid };
  }

  return { ok: true, categories: valid };
}

/**
 * Boundary validator for Convex mutations: throws on unknown categories and returns
 * a clean deduplicated list of validated PromptPackCategory values.
 */
export function assertValidPromptPackCategories(
  input: ReadonlyArray<string>
): Array<PromptPackCategory> {
  const parsed = parsePromptPackCategories(input);
  if ("invalidCategories" in parsed) {
    const sample = parsed.invalidCategories
      .slice(0, 5)
      .map((s) => s.slice(0, 32));
    throw new Error(
      `Invalid prompt pack ${parsed.invalidCategories.length === 1 ? "category" : "categories"}: ${sample.join(", ")}`
    );
  }
  return parsed.categories;
}

/**
 * Filter active question cards by the room's selected prompt packs.
 * Falls back cleanly to all provided cards when selection is empty/undefined or yields 0 matches.
 */
export function filterCardsByCategories<T extends { readonly category?: string }>(
  cards: ReadonlyArray<T>,
  categories?: ReadonlyArray<string>
): Array<T> {
  if (!categories || categories.length === 0) {
    return [...cards];
  }

  const allowed = new Set(categories);
  const matching = cards.filter(
    (card) => card.category !== undefined && allowed.has(card.category)
  );

  return matching.length > 0 ? matching : [...cards];
}

export function getPromptPackLabel(category: string): string {
  const pack = PROMPT_PACKS.find((p) => p.id === category);
  return pack ? pack.label : category;
}
