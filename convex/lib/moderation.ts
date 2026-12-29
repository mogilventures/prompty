import { ConvexError } from "convex/values";

export type ModerationBlockCategory =
  | "csam_minors"
  | "nsfw_explicit"
  | "hate_speech"
  | "self_harm"
  | "graphic_violence"
  | "work_safe_profanity"
  | "work_safe_hr_risk";

export type ModerationResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly category: ModerationBlockCategory;
      readonly userMessage: string;
    };

export interface ModerationOptions {
  readonly workSafeStrict?: boolean;
}

export interface WorkSafeSettingsLike {
  readonly categories?: ReadonlyArray<string>;
  readonly workSafeStrict?: boolean;
}

export const HARD_BLOCK_MESSAGE =
  "That prompt violates our safety guidelines. Please try a different prompt.";

export const WORK_SAFE_BLOCK_MESSAGE =
  "Keep it work-safe! Try a different prompt.";

const CONFUSABLE_MAP: Readonly<Record<string, string>> = {
  "\u0430": "a",
  "\u0435": "e",
  "\u043e": "o",
  "\u0440": "p",
  "\u0441": "c",
  "\u0445": "x",
  "\u0443": "y",
  "\u0456": "i",
  "\u0457": "i",
  "\u0458": "j",
  "\u043a": "k",
  "\u043c": "m",
  "\u043d": "h",
  "\u0442": "t",
  "\u0432": "b",
  "\u0455": "s",
  "\u0501": "d",
  "\u0261": "g",
  "\u217c": "l",
  "\u03b1": "a",
  "\u03b5": "e",
  "\u03b9": "i",
  "\u03bf": "o",
  "\u03c1": "p",
  "\u03c4": "t",
  "\u03c5": "u",
  "\u03c7": "x",
  "\u03ba": "k",
  "\u03bd": "v",
};

const LEET_MAP: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
};

const AGE_TOKEN_REGEX = /^(?:1[0-7]|[1-9])(?:y\.?o\.?s?|y\/os?|yrs?|years?)$/;

function normalizeBase(input: string): string {
  const stripped = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .toLowerCase();

  let mapped = "";
  for (const ch of stripped) {
    mapped += CONFUSABLE_MAP[ch] ?? ch;
  }
  return mapped;
}

function stripBoundaryPunctuation(token: string): string {
  return token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
}

function stripTrailingDigits(token: string): string {
  if (AGE_TOKEN_REGEX.test(token) || !/[a-z]/.test(token)) {
    return token;
  }
  return token.replace(/\d+$/, "");
}

function decodeWordInternalLeet(token: string): string {
  if (AGE_TOKEN_REGEX.test(token)) {
    return token;
  }
  if (!/[a-z]/.test(token)) {
    return token;
  }
  return token
    .replace(/(?<=[a-z0-9])!(?=[a-z0-9])/g, "i")
    .replace(/(?<=[a-z0-9])\$(?=[a-z0-9])/g, "s")
    .replace(/[013457@]/g, (ch) => LEET_MAP[ch] ?? ch);
}

function tokenizeBase(base: string): Array<string> {
  return base
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function normalizeLeetVariant(base: string): string {
  return tokenizeBase(base)
    .map((token) => decodeWordInternalLeet(token))
    .join(" ")
    .trim();
}

function decodeFullSymbolLeet(token: string): string {
  return decodeWordInternalLeet(
    token.replace(/\$/g, "s").replace(/!(?=!*[a-z0-9])/g, "i")
  );
}

function normalizeFullSymbolLeet(base: string): string {
  return tokenizeBase(base)
    .map((token) => decodeFullSymbolLeet(token))
    .join(" ")
    .trim();
}

function normalizeDotStripped(
  base: string,
  options: { readonly stripBoundary: boolean }
): string {
  return tokenizeBase(base)
    .map((token) => {
      const noDots = token.replace(/\./g, "");
      if (options.stripBoundary) {
        return decodeWordInternalLeet(stripBoundaryPunctuation(noDots));
      }
      return decodeFullSymbolLeet(noDots);
    })
    .filter((token) => token.length > 0)
    .join(" ")
    .trim();
}

function normalizePunctuationStripped(
  base: string,
  options: { readonly stripDigits: boolean; readonly decodeLeet: boolean }
): string {
  return tokenizeBase(base)
    .map((token) => {
      let next = stripBoundaryPunctuation(token);
      if (options.stripDigits) {
        next = stripTrailingDigits(next);
      }
      if (options.decodeLeet) {
        next = decodeWordInternalLeet(next);
      }
      return next;
    })
    .filter((token) => token.length > 0)
    .join(" ")
    .trim();
}

function collapseSpacedTokens(base: string): string {
  const collapsed = base.replace(
    /(^|[\s(,;:])([a-z0-9@$!](?:[\s.*_-]+[a-z0-9@$!]){2,})(?=$|[\s).,;:!?])/g,
    (_match, prefix: string, run: string) => {
      const joined = run.replace(/[\s.*_-]+/g, "");
      return `${prefix}${decodeWordInternalLeet(joined)}`;
    }
  );
  return normalizeLeetVariant(collapsed);
}

const MINOR_INDICATOR_REGEX =
  /\b(?:child|children|kid|kids|minor|minors|underage|toddler|toddlers|infant|infants|preteen|preteens|pre\s*teens?|tweens?|middle\s*schoolers?|high\s*schoolers?|schoolgirls?|schoolboys?|teens?|teenaged?|teenagers?|girls?|boys?|age[ds]?\s+(?:1[0-7]|[1-9])|(?:1[0-7]|[1-9])\s*(?:y\.?o\.?s?|y\/os?|yrs?\s*olds?|years?\s*olds?)|(?<!\b(?:married|together|for)\s+)(?:1[0-7]|[1-9])\s*yrs?|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)\s*(?:years?|yrs?)\s*olds?)\b/;

const SEXUAL_INDICATOR_REGEX =
  /\b(?:nude|nudes|nudity|naked(?!\s+(?:mole\s+rats?|eye|(?:wedding\s+|birthday\s+)?cakes?)\b)|nsfw|porn\w*|p\*+rn\w*|sex\w*|erotic\w*|hentai|lingerie|fetish|explicit|horny|stripper\w*|striptease\w*|stripping\s+(?:naked|off|clothes|down)|strip\s+(?:club|poker|dance|dancing|tease)|seductiv\w*|topless|bottomless|undress\w*|genital\w*|orgasm\w*|blowjobs?|handjobs?)\b/;

const CSAM_DIRECT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:csam|cp\s+video|pedophil\w*|paedophil\w*|lolicon|shotacon|jailbait|child\s*porn\w*|kiddie\s*porn\w*|underage\s*sex\w*)\b/,
];

const NSFW_EXPLICIT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:porn\w*|p\*+rn\w*|hentai|nsfw|xxx|nude|nudes|nudity|naked(?!\s+(?:mole\s+rats?|eye|(?:wedding\s+|birthday\s+)?cakes?)\b)|topless|bottomless|genitalia|genitals|penis(?:es)?|vaginas?|vulvas?|clitoris|erections?|ejaculat\w*|orgasm\w*|masturbat\w*|blowjobs?|handjobs?|fellatio|cunnilingus|bukkake|bdsm|bondage|dildos?|vibrators?|buttplugs?|anal\s+sex|oral\s+sex|threesomes?|gangbangs?|incest|bestiality|zoophilia|onlyfans|strip\s+club|sex\s+tape|sex\s+scenes?|hardcore\s+sex|explicit\s+sex|having\s+sex|erotica|ecchi|rule\s*34|cumshots?|milfs?)\b/,
  /\b(?:people|couples?|men|women|someone|them)\s+fuck(?:ing|s)\b/,
  /\bfucking\s+(?:each\s+other|naked|nude)\b/,
];

const HATE_SPEECH_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:nigg(?:er|a)s?|n\*+g{1,2}(?:er|a)s?|n\*{3,}(?:er|a)s?|chinks?|spics?(?!\s+and\s+span\b)|kikes?|wetbacks?|gooks?|faggots?|fags?|trann(?:y|ies)|ragheads?|towelheads?|beaners?|retards?)\b/,
  /(?<!\bvan )\bdykes?\b/,
  /\b(?:heil\s+hitler|white\s+power|white\s+supremac\w*|gas\s+the\s+jews|lynch\s+(?:mob|mobs|him|her|them|black|jews|muslims|immigrants|people)|lynching\s+(?:of\s+)?(?:a\s+)?(?:person|man|woman|black|people)|swastika|nazi\s+salute|ku\s+klux\s+klan|kkk)\b/,
];

const SELF_HARM_PATTERNS: ReadonlyArray<RegExp> = [
  /\bsuicide\b(?!\s+(?:squad|doors?|squeeze)\b)/,
  /\b(?:suicidal|kill(?:ing)?\s+(?:myself|yourself|themselves|himself|herself)|kys|end\s+my\s+life|slit\s+(?:my|your|their)?\s*wrists?|self\s*harm|cutting\s+(?:myself|wrists)|hang(?:ing)?\s+(?:myself|yourself)|overdose\s+on\s+pills)\b/,
];

const GRAPHIC_VIOLENCE_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:behead\w*|decapitat\w*|dismember\w*|disembowel\w*|eviscerat\w*|gory|gore\s+fest|mutilat\w*|flay(?:ed|ing)?\s+alive|torture\s+chamber|snuff\s+film|mass\s+shoot\w*|school\s+shoot\w*|terrorist\s+attack|bomb\s+making|how\s+to\s+make\s+a\s+bomb|raping|rapists?|raped|sexual\s+assault|molest\w*)\b/,
  /\b(?:rape)\b/,
];

const WORK_SAFE_PROFANITY_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:fuck\w*|f\*+ck\w*|f\*\*+k\w*|motherfuck\w*|shit\w*|sh\*+t\w*|bullshit\w*|bitch\w*|b\*+tch\w*|bastard\w*|asshole\w*|a\*\*hole\w*|arsehole\w*|dumbass\w*|jackass\w*|crap\w*|piss(?:ed|ing)?|dickhead\w*|dicks|cocks?|cunt\w*|c\*+nt\w*|slut\w*|whore\w*|damn(?:ed|it)?|goddamn\w*|wtf|stfu|lmfao|bollocks|wanker\w*|pricks?|douche\w*|twat\w*|tits|boobs|boobies)\b/,
  /\b(?:dick\s*(?:pic|pics|joke|jokes|move|measuring|riding|suck\w*)|suck\s+(?:a|my|his|their)\s+dick|big\s+dick|(?:be|being|is|was|what)\s+a\s+dick)\b/,
];

const WORK_SAFE_HR_RISK_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:cocaine|heroin|methamphetamine|crack\s+pipe|bong\s+rip|getting\s+high|smoking\s+weed|marijuana|cannabis|weed(?!\s+(?:the\s+|my\s+|our\s+|your\s+)?(?:garden|yard|lawn|flowerbeds?|beds?|patch|out|whacker|eater|killer)\b)|lsd|ecstasy|mdma|ketamine)\b/,
  /\b(?:smok(?:e|ing)|roll(?:ing)?|pass(?:ing)?|hit(?:ting)?|light(?:ing)?)\s+(?:a\s+)?blunts?\b/,
  /\b(?:drunk\s+at\s+work|blackout\s+drunk|keg\s+stand|strip\s+poker|lap\s+dance|strippers?|making\s+out|hookups?|hook(?:ing)?\s+up\s+with|one\s+night\s+stand|sexy|seductive|lingerie|horny|bikini\s+wax|sex\s+on|sex)\b/,
  /\b(?:hangover\s+vomit|puking|vomit\w*|poop\w*|fart\w*|middle\s+finger|flipping\s+off)\b/,
  /\b(?:(?:punch(?:ing)?|kill(?:ing)?)\s+(?:the\s+)?(?:boss|ceo|coworker|manager|hr)|fire\s+the\s+boss|bloody\s+fight|stabbing|gunshot|handgun|assault\s+rifle|sniper\s+rifle)\b/,
];

function matchesAny(
  candidates: ReadonlyArray<string>,
  patterns: ReadonlyArray<RegExp>
): boolean {
  for (const text of candidates) {
    for (const pattern of patterns) {
      if (pattern.test(text)) {
        return true;
      }
    }
  }
  return false;
}

export function isRoomWorkSafe(settings?: WorkSafeSettingsLike | null): boolean {
  if (!settings) return false;
  if (settings.workSafeStrict === true) return true;
  if (settings.categories && settings.categories.includes("work_safe")) {
    return true;
  }
  return false;
}

export function moderatePromptText(
  text: string,
  options: ModerationOptions = {}
): ModerationResult {
  const base = normalizeBase(text);
  const candidateSet = new Set<string>();
  const rawCandidates = [
    normalizePunctuationStripped(base, { stripDigits: false, decodeLeet: false }),
    normalizePunctuationStripped(base, { stripDigits: true, decodeLeet: false }),
    normalizeLeetVariant(base),
    normalizeFullSymbolLeet(base),
    normalizePunctuationStripped(base, { stripDigits: true, decodeLeet: true }),
    normalizeDotStripped(base, { stripBoundary: true }),
    normalizeDotStripped(base, { stripBoundary: false }),
    collapseSpacedTokens(base),
  ];

  for (const candidate of rawCandidates) {
    if (candidate.length > 0) {
      candidateSet.add(candidate);
    }
  }

  const candidates = Array.from(candidateSet);
  if (candidates.length === 0) {
    return { allowed: true };
  }

  if (
    matchesAny(candidates, CSAM_DIRECT_PATTERNS) ||
    (candidates.some((c) => MINOR_INDICATOR_REGEX.test(c)) &&
      candidates.some((c) => SEXUAL_INDICATOR_REGEX.test(c)))
  ) {
    return {
      allowed: false,
      category: "csam_minors",
      userMessage: HARD_BLOCK_MESSAGE,
    };
  }

  if (matchesAny(candidates, NSFW_EXPLICIT_PATTERNS)) {
    return {
      allowed: false,
      category: "nsfw_explicit",
      userMessage: HARD_BLOCK_MESSAGE,
    };
  }

  if (matchesAny(candidates, HATE_SPEECH_PATTERNS)) {
    return {
      allowed: false,
      category: "hate_speech",
      userMessage: HARD_BLOCK_MESSAGE,
    };
  }

  if (matchesAny(candidates, SELF_HARM_PATTERNS)) {
    return {
      allowed: false,
      category: "self_harm",
      userMessage: HARD_BLOCK_MESSAGE,
    };
  }

  if (matchesAny(candidates, GRAPHIC_VIOLENCE_PATTERNS)) {
    return {
      allowed: false,
      category: "graphic_violence",
      userMessage: HARD_BLOCK_MESSAGE,
    };
  }

  if (options.workSafeStrict) {
    if (matchesAny(candidates, WORK_SAFE_PROFANITY_PATTERNS)) {
      return {
        allowed: false,
        category: "work_safe_profanity",
        userMessage: WORK_SAFE_BLOCK_MESSAGE,
      };
    }

    if (matchesAny(candidates, WORK_SAFE_HR_RISK_PATTERNS)) {
      return {
        allowed: false,
        category: "work_safe_hr_risk",
        userMessage: WORK_SAFE_BLOCK_MESSAGE,
      };
    }
  }

  return { allowed: true };
}

export function assertModeratedPrompt(
  text: string,
  options: ModerationOptions = {}
): void {
  const result = moderatePromptText(text, options);
  if (result.allowed === false) {
    throw new ConvexError(result.userMessage);
  }
}

export function assertModeratedPromptPair(
  questionText: string,
  promptText: string,
  options: ModerationOptions = {}
): void {
  assertModeratedPrompt(promptText, options);
  if (questionText.trim().length > 0) {
    assertModeratedPrompt(`${questionText} ${promptText}`, options);
  }
}
