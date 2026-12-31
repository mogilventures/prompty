import { v, type Infer } from "convex/values";

export const comedyLensValidator = v.union(
  v.literal("auto"),
  v.literal("ring_cam"),
  v.literal("flash_90s"),
  v.literal("local_news"),
  v.literal("wikihow"),
  v.literal("courtroom"),
  v.literal("museum_oil"),
);

export type ComedyLens = Infer<typeof comedyLensValidator>;

export const DEFAULT_COMEDY_LENS: ComedyLens = "auto";

export interface ComedyLensOption {
  readonly id: ComedyLens;
  readonly label: string;
  readonly description: string;
  readonly direction?: string;
}

export const COMEDY_LENSES: ReadonlyArray<ComedyLensOption> = [
  { id: "auto", label: "Auto", description: "Match the card" },
  {
    id: "ring_cam",
    label: "3am Ring Cam",
    description: "Grainy security camera still",
    direction:
      "a grainy wide-angle overhead porch or breakroom security camera still with a crisp timestamp 03:14:22 AM in the corner, harsh low-light surveillance grain, candid deadpan realism",
  },
  {
    id: "flash_90s",
    label: "90s Flash",
    description: "Disposable-camera snapshot",
    direction:
      "a candid 1990s disposable-camera snapshot with harsh direct on-camera flash, flat mundane indoor lighting, authentic dated color grain, deadpan facial expressions",
  },
  {
    id: "local_news",
    label: "Local News",
    description: "Live broadcast freeze-frame",
    direction:
      "a live local TV news broadcast freeze-frame with serious field framing, a broadcast chyron bar at the bottom with a crisp legible headline, candid stunned bystander energy",
  },
  {
    id: "wikihow",
    label: "WikiHow",
    description: "Overly polite how-to diagram",
    direction:
      "a deadpan instructional step-by-step WikiHow style flat editorial diagram with clean outlines, overly polite neutral facial expressions taking an absurd task completely seriously",
  },
  {
    id: "courtroom",
    label: "Courtroom",
    description: "Solemn courtroom sketch",
    direction:
      "an intense pastel-and-colored-pencil courtroom artist sketch with solemn legal drama over an absurd mundane scene",
  },
  {
    id: "museum_oil",
    label: "Museum Oil",
    description: "18th-century oil painting",
    direction:
      "a solemn museum-grade 18th-century classical oil painting with dramatic chiaroscuro lighting and deadpan regal expressions committed to an absurd modern subject",
  },
];

const LENS_DIRECTIONS = new Map(COMEDY_LENSES.map(({ id, direction }) => [id, direction]));

const DEFAULT_ARTIFACT_STYLE =
  "candid everyday documentary photography with harsh direct flash, a mundane real-world setting and unflattering fluorescent light";

const ARTIFACT_STYLES: ReadonlyArray<readonly [cue: RegExp, style: string]> = [
  [
    /\bdmv\b|\blicense photo\b/i,
    "an unflattering DMV license photo with a flat pale backdrop, harsh overhead fluorescent light and a dead-eyed stare into the lens",
  ],
  [
    /\bsecurity cam(?:era)?\b|\bsurveillance\b|\btrail cam\b|\bdoorbell\b|\bring cam(?:era)?\b/i,
    "a grainy fixed wide-angle security camera still with a crisp timestamp in the corner and harsh low-light surveillance grain",
  ],
  [
    /\byelp\b/i,
    "a badly framed customer phone photo attached to a 1-star Yelp review, with dim restaurant lighting and slight motion blur",
  ],
  [
    /\bbreaking news\b|\blocal news\b/i,
    "a live local TV news freeze-frame with serious field framing and a chyron bar at the bottom with a crisp legible headline",
  ],
  [
    /\bpolice (?:composite )?sketch\b|\bcomposite sketch\b/i,
    "a police composite sketch in graphite pencil on plain paper, a front-facing head and shoulders with a blank expression",
  ],
  [
    /\bcourtroom\b/i,
    "a pastel-and-colored-pencil courtroom artist sketch full of solemn legal drama",
  ],
  [
    /\bsigns?\b|\bplaque\b/i,
    "a straight-on documentary photo of a real weathered sign in its everyday location, with crisp legible lettering",
  ],
  [
    /\btapestry\b/i,
    "a faded woven medieval tapestry with visible threads, flat perspective and gravely serious figures",
  ],
  [
    /\bvictorian\b|\boil painting\b|\bmuseum\b/i,
    "a solemn museum-grade classical oil painting with dramatic chiaroscuro lighting and stern regal expressions",
  ],
  [
    /\bikea\b/i,
    "a black-and-white IKEA assembly manual page with plain line drawings, numbered steps and a calm faceless figure",
  ],
  [
    /\bwikihow\b|\bmanual\b/i,
    "a WikiHow style flat instructional diagram with clean outlines and polite neutral expressions",
  ],
  [
    /\bwedding\b/i,
    "a candid wedding photographer's frame with on-camera flash, a rented banquet hall and guests staring politely",
  ],
  [
    /\bsears\b|\bportrait\b/i,
    "a stiff department-store studio portrait with a mottled backdrop, soft box lighting, dated outfits and forced composure",
  ],
  [
    /\bzillow\b/i,
    "a wide-angle Zillow listing photo with flat overexposed realtor lighting and a completely ordinary suburban interior",
  ],
  [
    /\bcraigslist\b/i,
    "a hastily taken Craigslist listing photo shot on an old phone at the curb, with flat overcast daylight",
  ],
  [
    /\btattoo\b/i,
    "a close-up phone photo of a real fresh tattoo on reddened skin under harsh tattoo-shop light",
  ],
  [
    /\binfomercial\b/i,
    "a late-night 1990s infomercial freeze-frame with soft video blur, a beige kitchen set and an earnest presenter",
  ],
  [
    /\bbook\b|\bcover\b/i,
    "a straight-on photo of a cheaply printed, slightly scuffed real cover with a crisp legible title",
  ],
  [
    /\bdocumentary\b/i,
    "a gravely serious documentary film still with natural light, a long lens and restrained color",
  ],
  [
    /\bstock photo\b/i,
    "a sterile corporate stock photo with bright even office lighting and blankly professional expressions",
  ],
];

export function inferArtifactStyle(questionText: string): string {
  return (
    ARTIFACT_STYLES.find(([cue]) => cue.test(questionText))?.[1] ??
    DEFAULT_ARTIFACT_STYLE
  );
}

export function getLensDirection(lens: ComedyLens): string | undefined {
  return LENS_DIRECTIONS.get(lens);
}

export function buildDeadpanFallbackPrompt(
  questionText: string,
  userPrompt: string,
  lens: ComedyLens = DEFAULT_COMEDY_LENS,
): string {
  const scene = `${questionText.trim()} ${userPrompt.trim()}`.trim();
  const style = getLensDirection(lens) ?? inferArtifactStyle(questionText);
  return [
    /[.!?]$/.test(scene) ? scene : `${scene}.`,
    `Shown as ${style}.`,
    "Played completely straight: anyone in the scene looks serious, unbothered and slightly exhausted, as if this were an ordinary Tuesday.",
    "One clear focal point in a mundane, believable setting.",
  ].join(" ");
}
