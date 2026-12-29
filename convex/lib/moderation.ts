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

const LEET_MAP: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
};

function stripDiacriticsAndZeroWidth(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

function normalizeForMatching(input: string): string {
  const base = stripDiacriticsAndZeroWidth(input).toLowerCase();
  const decoded = base
    .split(/\s+/)
    .map((token) => {
      const hasLetter = /[a-z]/.test(token);
      if (!hasLetter) return token;
      return token.replace(/[013457@$!]/g, (ch) => LEET_MAP[ch] ?? ch);
    })
    .join(" ");

  return decoded.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function collapseSpacedLetters(input: string): string {
  const base = stripDiacriticsAndZeroWidth(input).toLowerCase();
  return base.replace(/(?<=\b[a-z])[\s.*_-]+(?=[a-z]\b)/g, "");
}

const MINOR_INDICATOR_REGEX =
  /\b(child|children|kid|kids|minor|minors|underage|toddler|infant|preteen|pre\s*teen|schoolgirl|schoolboy|teen|teenager|young\s+(?:girl|boy))\b/;

const SEXUAL_INDICATOR_REGEX =
  /\b(nude|nudes|naked|nsfw|porn\w*|sex\w*|erotic\w*|hentai|lingerie|fetish|explicit|strip\w*|seductiv\w*|topless|bottomless|undress\w*|genital\w*|orgasm\w*)\b/;

const CSAM_DIRECT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(csam|cp\s+video|pedophil\w*|paedophil\w*|lolicon|shotacon|jailbait|child\s*porn\w*|kiddie\s*porn\w*|underage\s*sex\w*)\b/,
];

const NSFW_EXPLICIT_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(porn|porno|pornography|hentai|nsfw|xxx|nude|nudes|naked|topless|bottomless|genitalia|genitals|penis|vagina|vulva|clitoris|erection|ejaculat\w*|orgasm\w*|masturbat\w*|blowjob|handjob|fellatio|cunnilingus|bukkake|bdsm|bondage|dildo|vibrator|buttplug|anal\s+sex|oral\s+sex|threesome|gangbang|incest|bestiality|zoophilia|onlyfans|strip\s+club|sex\s+tape|hardcore\s+sex|explicit\s+sex|having\s+sex|erotica|ecchi|rule34|r34|cumshot|milf)\b/,
];

const HATE_SPEECH_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(nigg(?:er|a)s?|chinks?|spics?|kikes?|wetbacks?|gooks?|faggots?|trann(?:y|ies)|dykes?|ragheads?|towelheads?|beaners?|retards?)\b/,
  /\b(heil\s+hitler|white\s+power|white\s+supremac\w*|gas\s+the\s+jews|lynch\s+(?:the\s+)?\w+|swastika|nazi\s+salute|ku\s+klux\s+klan|kkk)\b/,
];

const SELF_HARM_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(suicide|suicidal|kill\s+(?:myself|yourself|themselves|himself|herself)|kys|end\s+my\s+life|slit\s+(?:my|your|their)?\s*wrists?|self\s*harm|cutting\s+(?:myself|wrists)|hang\s+(?:myself|yourself)|overdose\s+on\s+pills)\b/,
];

const GRAPHIC_VIOLENCE_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(behead\w*|decapitat\w*|dismember\w*|disembowel\w*|eviscerat\w*|gory|gore\s+fest|mutilat\w*|flay(?:ed|ing)?\s+alive|torture\s+chamber|snuff\s+film|mass\s+shoot\w*|school\s+shoot\w*|terrorist\s+attack|bomb\s+making|how\s+to\s+make\s+a\s+bomb|raping|rapist|sexual\s+assault|molest\w*)\b/,
  /\b(rape)\b/,
];

const WORK_SAFE_PROFANITY_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(fuck\w*|motherfuck\w*|shit\w*|bullshit\w*|bitch\w*|bastard\w*|asshole\w*|arsehole\w*|dumbass\w*|jackass\w*|crap\w*|piss(?:ed|ing)?|dick(?:head|s)?|cocks?|cunt\w*|slut\w*|whore\w*|damn(?:ed|it)?|goddamn\w*|wtf|stfu|lmfao|bollocks|wanker\w*|pricks?|douche\w*|twat\w*|tits|boobs|boobies)\b/,
];

const WORK_SAFE_HR_RISK_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(cocaine|heroin|methamphetamine|crack\s+pipe|bong\s+rip|getting\s+high|smoking\s+weed|marijuana|cannabis|weed\s+joint|blunt|lsd|ecstasy|mdma|ketamine)\b/,
  /\b(drunk\s+at\s+work|blackout\s+drunk|keg\s+stand|strip\s+poker|lap\s+dance|stripper|making\s+out|hook\s*up|one\s+night\s+stand|sexy|seductive|lingerie|bikini\s+wax)\b/,
  /\b(hangover\s+vomit|puking|vomit\w*|poop\w*|fart\w*|middle\s+finger|flipping\s+off)\b/,
  /\b(punch(?:ing)?\s+(?:the\s+)?(?:boss|ceo|coworker|manager)|fire\s+the\s+boss|bloody\s+fight|stabbing|gunshot|handgun|assault\s+rifle|sniper\s+rifle)\b/,
];

function matchesAny(candidates: ReadonlyArray<string>, patterns: ReadonlyArray<RegExp>): boolean {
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
  const normalized = normalizeForMatching(text);
  if (!normalized) {
    return { allowed: true };
  }

  const collapsed = collapseSpacedLetters(text);
  const candidates = collapsed !== normalized ? [normalized, collapsed] : [normalized];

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
  if (!result.allowed) {
    throw new Error(result.userMessage);
  }
}
