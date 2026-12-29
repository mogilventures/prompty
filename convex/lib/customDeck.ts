import { moderatePromptText } from "./moderation";

export const CUSTOM_DECK_OCCASIONS = [
  "bachelorette",
  "wedding",
  "birthday",
  "corporate",
  "custom",
] as const;

export type CustomDeckOccasion = (typeof CUSTOM_DECK_OCCASIONS)[number];

export interface OccasionMetadata {
  readonly id: CustomDeckOccasion;
  readonly label: string;
  readonly shortLabel: string;
  readonly honoreeLabel: string;
  readonly honoreePlaceholder: string;
  readonly description: string;
  readonly workSafeDefault: boolean;
}

export const OCCASION_METADATA: ReadonlyArray<OccasionMetadata> = [
  {
    id: "bachelorette",
    label: "Bachelorette / Bachelor",
    shortLabel: "Bachelorette",
    honoreeLabel: "Guest of Honor",
    honoreePlaceholder: "e.g. Maya",
    description: "Weekend trip legends, group-chat lore & VIP roast cards",
    workSafeDefault: false,
  },
  {
    id: "wedding",
    label: "Wedding / Engagement",
    shortLabel: "Wedding",
    honoreeLabel: "Couple or Honoree",
    honoreePlaceholder: "e.g. Alex & Jordan",
    description: "Rehearsal dinner laughs, how-they-met myths & future milestones",
    workSafeDefault: true,
  },
  {
    id: "birthday",
    label: "Milestone Birthday",
    shortLabel: "Birthday",
    honoreeLabel: "Birthday Star",
    honoreePlaceholder: "e.g. Marcus",
    description: "Iconic habits, signature catchphrases & hall-of-fame tributes",
    workSafeDefault: false,
  },
  {
    id: "corporate",
    label: "Corporate / Team Offsite",
    shortLabel: "Team Offsite",
    honoreeLabel: "Team or Company",
    honoreePlaceholder: "e.g. Acme Product Team",
    description: "Work-safe Slack memes, sprint lore & remote-work comedy",
    workSafeDefault: true,
  },
  {
    id: "custom",
    label: "Custom Party",
    shortLabel: "Custom",
    honoreeLabel: "Honoree or Group Name",
    honoreePlaceholder: "e.g. The Friday Crew",
    description: "Game nights, reunions, farewells & housewarmings",
    workSafeDefault: false,
  },
] as const;

export const CUSTOM_DECK_LIMITS = {
  MIN_TITLE_LENGTH: 2,
  MAX_TITLE_LENGTH: 80,
  MIN_PROMPTS: 1,
  MAX_PROMPTS: 30,
  MIN_PROMPT_LENGTH: 5,
  MAX_PROMPT_LENGTH: 180,
  DEFAULT_CARD_COUNT: 12,
} as const;

export interface InsideJokeDeckInput {
  readonly occasion: CustomDeckOccasion;
  readonly honoreeName: string;
  readonly insideJokes: ReadonlyArray<string>;
  readonly quirks: ReadonlyArray<string>;
  readonly favoritePlaces: ReadonlyArray<string>;
  readonly catchphrase?: string;
  readonly dreamJobOrSuperpower?: string;
  readonly guiltyPleasure?: string;
  readonly groupNickname?: string;
  readonly unforgettableMoment?: string;
  readonly workSafeStrict?: boolean;
}

export interface BuiltInsideJokeDeck {
  readonly title: string;
  readonly occasion: CustomDeckOccasion;
  readonly honoreeName: string;
  readonly prompts: Array<string>;
  readonly filteredCount: number;
}

export interface DeckBuilderQuestion {
  readonly id:
    | "occasion"
    | "honoreeName"
    | "insideJoke1"
    | "insideJoke2"
    | "quirk1"
    | "quirk2"
    | "favoritePlace"
    | "catchphrase"
    | "guiltyPleasure"
    | "unforgettableMoment";
  readonly step: number;
  readonly label: string;
  readonly placeholder: string;
  readonly required: boolean;
}

export const CUSTOM_DECK_BUILDER_QUESTIONS: ReadonlyArray<DeckBuilderQuestion> = [
  {
    id: "occasion",
    step: 1,
    label: "What's the occasion?",
    placeholder: "Bachelorette, Birthday, Team Offsite...",
    required: true,
  },
  {
    id: "honoreeName",
    step: 2,
    label: "Who is the star of the deck?",
    placeholder: "e.g. Maya, Alex & Jordan, or Acme Product Team",
    required: true,
  },
  {
    id: "insideJoke1",
    step: 3,
    label: "Inside joke #1 everyone instantly gets",
    placeholder: "e.g. the 2am Taco Bell detour",
    required: false,
  },
  {
    id: "insideJoke2",
    step: 4,
    label: "Inside joke #2 or running bit",
    placeholder: "e.g. always claiming '5 minutes away'",
    required: false,
  },
  {
    id: "quirk1",
    step: 5,
    label: "Signature quirk or habit #1",
    placeholder: "e.g. iced coffee in freezing rain",
    required: false,
  },
  {
    id: "quirk2",
    step: 6,
    label: "Signature quirk or obsession #2",
    placeholder: "e.g. color-coded spreadsheets for brunch",
    required: false,
  },
  {
    id: "favoritePlace",
    step: 7,
    label: "Favorite hangout, city, or venue",
    placeholder: "e.g. Cabo, the corner karaoke bar, or Slack #random",
    required: false,
  },
  {
    id: "catchphrase",
    step: 8,
    label: "Iconic catchphrase or motto",
    placeholder: "e.g. 'Let's circle back after snacks'",
    required: false,
  },
  {
    id: "guiltyPleasure",
    step: 9,
    label: "Guilty pleasure or comfort obsession",
    placeholder: "e.g. reality TV marathons & truffle fries",
    required: false,
  },
  {
    id: "unforgettableMoment",
    step: 10,
    label: "One unforgettable group moment",
    placeholder: "e.g. getting lost on the golf cart",
    required: false,
  },
] as const;

function cleanFragment(value: string | undefined, maxLength = 64): string {
  if (!value) return "";
  return value
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function cleanList(items: ReadonlyArray<string>, maxLength = 64): Array<string> {
  const result: Array<string> = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const cleaned = cleanFragment(raw, maxLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

function getOccasionDefaults(occasion: CustomDeckOccasion): {
  readonly honoree: string;
  readonly joke1: string;
  readonly joke2: string;
  readonly quirk1: string;
  readonly quirk2: string;
  readonly place: string;
  readonly catchphrase: string;
  readonly guiltyPleasure: string;
  readonly moment: string;
  readonly superpower: string;
  readonly titlePrefix: string;
} {
  switch (occasion) {
    case "bachelorette":
      return {
        honoree: "the Bride-to-Be",
        joke1: "the group chat itinerary",
        joke2: "missing the first flight check-in",
        quirk1: "matching sunglasses for every photo",
        quirk2: "ordering espresso martinis at brunch",
        place: "the VIP cabana",
        catchphrase: "What happens on the weekend trip stays in the recap",
        guiltyPleasure: "late-night room service fries",
        moment: "losing the hotel key card in ten minutes",
        superpower: "turning any brunch into a dance floor",
        titlePrefix: "Bachelorette VIP Deck",
      };
    case "wedding":
      return {
        honoree: "the Happy Couple",
        joke1: "how they actually met",
        joke2: "debating the seating chart",
        quirk1: "stealing each other's hoodies",
        quirk2: "turning every vacation into a food tour",
        place: "their favorite coffee shop",
        catchphrase: "Best decision ever",
        guiltyPleasure: "midnight cake tasting",
        moment: "the surprise proposal plot twist",
        superpower: "finishing each other's sentences",
        titlePrefix: "Wedding Celebration Deck",
      };
    case "birthday":
      return {
        honoree: "the Birthday Star",
        joke1: "claiming to be five minutes away",
        joke2: "the legendary group-chat meme",
        quirk1: "iced coffee in any weather",
        quirk2: "making an overly dramatic entrance",
        place: "the neighborhood karaoke lounge",
        catchphrase: "It's basically still my birthday month",
        guiltyPleasure: "extra dessert at midnight",
        moment: "the plot twist at last year's party",
        superpower: "finding the best snacks in any room",
        titlePrefix: "Birthday Roast & Tribute",
      };
    case "corporate":
      return {
        honoree: "the Team",
        joke1: "a meeting that could have been a Slack message",
        joke2: "forgetting to unmute during the big demo",
        quirk1: "custom emoji reactions to every announcement",
        quirk2: "color-coded project spreadsheets",
        place: "the virtual coffee break room",
        catchphrase: "Let's take this offline and circle back",
        guiltyPleasure: "free office snack restock day",
        moment: "shipping on Friday right before the buzzer",
        superpower: "turning chaos into a neat slide deck",
        titlePrefix: "Team Offsite Deck",
      };
    case "custom":
      return {
        honoree: "the Guest of Honor",
        joke1: "the legendary group-chat lore",
        joke2: "the unplanned midnight detour",
        quirk1: "strong opinions about pizza toppings",
        quirk2: "collecting hobbies every other weekend",
        place: "the regular hangout spot",
        catchphrase: "Trust the process",
        guiltyPleasure: "binge-watching comfort shows",
        moment: "the night nobody will ever live down",
        superpower: "convincing everyone to say yes to one more round",
        titlePrefix: "Custom Inside-Joke Deck",
      };
  }
}

function getSafeFallbackCards(
  honoree: string,
  occasion: CustomDeckOccasion
): Array<string> {
  if (occasion === "corporate") {
    return [
      `The official ${honoree} action figure, complete with tiny headset and emergency coffee mug`,
      `A dramatic movie poster for "${honoree}: The Q4 Launch Miracle"`,
      `Breaking news broadcast live from ${honoree}'s Friday afternoon standup`,
      `A Renaissance oil painting of ${honoree} celebrating inbox zero`,
      `A theme park roller coaster inspired by ${honoree}'s sprint planning`,
      `The limited-edition cereal box endorsed by ${honoree}`,
      `A museum exhibit plaque honoring ${honoree}'s greatest Slack thread`,
      `A vintage travel postcard from ${honoree}'s dream team offsite`,
      `A superhero headquarters designed specifically for ${honoree}`,
      `The championship trophy ${honoree} secretly deserves this quarter`,
      `A wildlife documentary following ${honoree} in search of afternoon snacks`,
      `A billboard on the highway advertising ${honoree}'s hot takes`,
    ];
  }

  return [
    `The official ${honoree} commemorative postage stamp`,
    `A dramatic blockbuster movie poster starring ${honoree}`,
    `A museum exhibit dedicated to ${honoree}'s finest party moment`,
    `The limited-edition action figure of ${honoree} with 3 absurd accessories`,
    `A breaking news broadcast covering ${honoree}'s latest grand entrance`,
    `A theme park ride designed entirely around ${honoree}'s personality`,
    `A Renaissance oil painting capturing ${honoree} in peak dramatic form`,
    `A glossy magazine cover naming ${honoree} Person of the Year`,
    `A breakfast cereal box invented by and featuring ${honoree}`,
    `A highway billboard announcing ${honoree}'s unofficial fan club`,
    `A championship trophy awarded to ${honoree} for unmatched energy`,
    `A storybook illustration of ${honoree}'s next legendary adventure`,
  ];
}

export function isValidCustomDeckOccasion(
  value: string
): value is CustomDeckOccasion {
  return (CUSTOM_DECK_OCCASIONS as ReadonlyArray<string>).includes(value);
}

export function buildInsideJokeDeck(
  input: InsideJokeDeckInput
): BuiltInsideJokeDeck {
  const defaults = getOccasionDefaults(input.occasion);
  const workSafeStrict =
    input.workSafeStrict ?? input.occasion === "corporate";

  const rawHonoree = cleanFragment(input.honoreeName, 48);
  const honoreeModerated =
    rawHonoree &&
    moderatePromptText(rawHonoree, { workSafeStrict }).allowed
      ? rawHonoree
      : defaults.honoree;

  const jokes = cleanList(input.insideJokes);
  const quirks = cleanList(input.quirks);
  const places = cleanList(input.favoritePlaces);

  const joke1 = jokes[0] ?? defaults.joke1;
  const joke2 = jokes[1] ?? jokes[0] ?? defaults.joke2;
  const quirk1 = quirks[0] ?? defaults.quirk1;
  const quirk2 = quirks[1] ?? quirks[0] ?? defaults.quirk2;
  const place = places[0] ?? defaults.place;
  const secondPlace = places[1] ?? place;
  const catchphrase = cleanFragment(input.catchphrase, 64) || defaults.catchphrase;
  const guiltyPleasure =
    cleanFragment(input.guiltyPleasure, 64) || defaults.guiltyPleasure;
  const moment =
    cleanFragment(input.unforgettableMoment, 72) || defaults.moment;
  const superpower =
    cleanFragment(input.dreamJobOrSuperpower, 64) || defaults.superpower;
  const groupTag = cleanFragment(input.groupNickname, 48);

  const candidates: Array<string> = [
    `A blockbuster movie poster starring ${honoreeModerated} titled "${joke1}"`,
    `A museum exhibit preserving ${honoreeModerated}'s legendary relationship with ${quirk1}`,
    `Breaking news live from ${place}: ${honoreeModerated} strikes again with ${joke2}`,
    `The limited-edition ${honoreeModerated} action figure, complete with ${guiltyPleasure} accessory`,
    `A Renaissance oil painting of ${honoreeModerated} mid-monologue saying "${catchphrase}"`,
    `A theme park roller coaster at ${secondPlace} based on ${moment}`,
    `The official breakfast cereal box endorsed by ${honoreeModerated}, now with extra ${quirk2}`,
    `A glossy magazine cover naming ${honoreeModerated} world champion of ${superpower}`,
    `A highway billboard announcing ${honoreeModerated}'s exclusive club for fans of ${joke1}`,
    `A wildlife documentary narrating ${honoreeModerated} discovering ${guiltyPleasure} in the wild`,
    groupTag
      ? `The championship banner honoring ${groupTag} and ${honoreeModerated} surviving ${joke2}`
      : `A dramatic courtroom sketch of ${honoreeModerated} defending ${quirk1}`,
    `A vintage travel postcard from ${place} featuring ${honoreeModerated} and ${moment}`,
  ];

  const approved: Array<string> = [];
  const seen = new Set<string>();
  let filteredCount = 0;

  for (const candidate of candidates) {
    const trimmed = candidate.slice(0, CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH).trim();
    const check = moderatePromptText(trimmed, { workSafeStrict });
    if (!check.allowed) {
      filteredCount += 1;
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      approved.push(trimmed);
    }
  }

  if (approved.length < CUSTOM_DECK_LIMITS.DEFAULT_CARD_COUNT) {
    for (const fallback of getSafeFallbackCards(honoreeModerated, input.occasion)) {
      if (approved.length >= CUSTOM_DECK_LIMITS.DEFAULT_CARD_COUNT) break;
      const trimmed = fallback.slice(0, CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH).trim();
      const key = trimmed.toLowerCase();
      if (!seen.has(key) && moderatePromptText(trimmed, { workSafeStrict }).allowed) {
        seen.add(key);
        approved.push(trimmed);
      }
    }
  }

  const title = rawHonoree
    ? `${honoreeModerated} — ${defaults.titlePrefix}`.slice(
        0,
        CUSTOM_DECK_LIMITS.MAX_TITLE_LENGTH
      )
    : defaults.titlePrefix;

  return {
    title,
    occasion: input.occasion,
    honoreeName: honoreeModerated,
    prompts: approved.slice(0, CUSTOM_DECK_LIMITS.DEFAULT_CARD_COUNT),
    filteredCount,
  };
}

export function validateAndSanitizeDeckPrompts(
  prompts: ReadonlyArray<string>,
  options: { readonly workSafeStrict?: boolean } = {}
): Array<string> {
  const sanitized: Array<string> = [];
  const seen = new Set<string>();

  for (const raw of prompts) {
    const cleaned = raw.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
    if (!cleaned) continue;

    if (cleaned.length < CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH) {
      throw new Error(
        `Each custom card must be at least ${CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH} characters`
      );
    }
    if (cleaned.length > CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH) {
      throw new Error(
        `Each custom card must be ${CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH} characters or less`
      );
    }

    const moderation = moderatePromptText(cleaned, {
      workSafeStrict: options.workSafeStrict,
    });
    if (!moderation.allowed) {
      throw new Error(moderation.userMessage);
    }

    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      sanitized.push(cleaned);
    }
  }

  if (sanitized.length < CUSTOM_DECK_LIMITS.MIN_PROMPTS) {
    throw new Error("Add at least 1 prompt card to save your deck");
  }
  if (sanitized.length > CUSTOM_DECK_LIMITS.MAX_PROMPTS) {
    throw new Error(
      `Custom decks can have at most ${CUSTOM_DECK_LIMITS.MAX_PROMPTS} prompt cards`
    );
  }

  return sanitized;
}
