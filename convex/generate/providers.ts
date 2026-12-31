import { v } from "convex/values";
import { DEFAULT_COMEDY_LENS, type ComedyLens } from "../lib/comedyLens";

export const CANONICAL_IMAGE_MODELS = [
  "google/gemini-2.5-flash-image",
  "fal/flux-schnell",
  "openai/gpt-image-2.5-flare",
] as const;

export type CanonicalImageModel = (typeof CANONICAL_IMAGE_MODELS)[number];

export const LEGACY_IMAGE_MODEL_ALIASES = {
  "google/gemini-3-pro-image-preview": "google/gemini-2.5-flash-image",
  "openai/dall-e-3": "openai/gpt-image-2.5-flare",
  "openai/gpt-4o-vision-edit": "openai/gpt-image-2.5-flare",
} as const satisfies Record<string, CanonicalImageModel>;

export type LegacyImageModel = keyof typeof LEGACY_IMAGE_MODEL_ALIASES;
export type AcceptedImageModel = CanonicalImageModel | LegacyImageModel;

export type ImageProviderName = "google" | "fal" | "openai";

export const DEFAULT_IMAGE_MODEL: CanonicalImageModel = "fal/flux-schnell";

export const DEFAULT_PROVIDER_ORDER: readonly CanonicalImageModel[] = [
  "fal/flux-schnell",
  "openai/gpt-image-2.5-flare",
  "google/gemini-2.5-flash-image",
] as const;

export const IMAGE_MODEL_COST_USD: Readonly<
  Record<CanonicalImageModel, number>
> = {
  "fal/flux-schnell": 0.003,
  "google/gemini-2.5-flash-image": 0.039,
  "openai/gpt-image-2.5-flare": 0.007,
};

export const DEFAULT_MAX_IMAGE_COST_USD = 0.04;

export const SAFETY_BLOCK_MESSAGE =
  "The image safety filter blocked this prompt. Try a different idea.";

export const IMAGE_GENERATION_FAILED_MESSAGE =
  "This image couldn't be generated.";

export const NO_PROVIDERS_AVAILABLE_MESSAGE =
  "No image generation providers are available. Set OPENAI_API_KEY, FAL_KEY or GEMINI_API_KEY and check MAX_IMAGE_COST_USD.";

const PROVIDER_COOLDOWN_STATUSES = new Set([401, 402, 403]);
const PROVIDER_COOLDOWN_PATTERN =
  /RESOURCE_EXHAUSTED|insufficient_quota|billing_hard_limit_reached|API_KEY_INVALID|invalid_api_key/;

export class ProviderHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

export function shouldCooldownProvider(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const { status, code } = error as Error & {
    status?: unknown;
    code?: unknown;
  };
  return (
    (typeof status === "number" && PROVIDER_COOLDOWN_STATUSES.has(status)) ||
    PROVIDER_COOLDOWN_PATTERN.test(`${String(code)} ${error.message}`)
  );
}

export class ImageSafetyBlockError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "ImageSafetyBlockError";
  }
}

export const IMAGE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const acceptedImageModelValidator = v.union(
  v.literal("google/gemini-2.5-flash-image"),
  v.literal("google/gemini-3-pro-image-preview"),
  v.literal("fal/flux-schnell"),
  v.literal("openai/dall-e-3"),
  v.literal("openai/gpt-4o-vision-edit"),
  v.literal("openai/gpt-image-2.5-flare"),
);

export interface ProviderEnv {
  [key: string]: string | undefined;
  GEMINI_API_KEY?: string;
  GOOGLE_GENAI_API_KEY?: string;
  GOOGLE_AI_API_KEY?: string;
  FAL_KEY?: string;
  OPENAI_API_KEY?: string;
  IMAGE_PROVIDER_ORDER?: string;
  MAX_IMAGE_COST_USD?: string;
}

export function resolveGoogleApiKey(env: ProviderEnv): string | undefined {
  return (
    env.GEMINI_API_KEY?.trim() ||
    env.GOOGLE_GENAI_API_KEY?.trim() ||
    env.GOOGLE_AI_API_KEY?.trim() ||
    undefined
  );
}

export interface ProviderModelDescriptor {
  id: CanonicalImageModel;
  name: string;
  provider: ImageProviderName;
}

export const PROVIDER_MODEL_CATALOG: readonly ProviderModelDescriptor[] = [
  {
    id: "google/gemini-2.5-flash-image",
    name: "Google Gemini 2.5 Flash Image",
    provider: "google",
  },
  {
    id: "fal/flux-schnell",
    name: "Fal.ai Flux Schnell",
    provider: "fal",
  },
  {
    id: "openai/gpt-image-2.5-flare",
    name: "OpenAI GPT Image 2.5 Flare",
    provider: "openai",
  },
] as const;

export interface ProviderImageMetadata {
  model: CanonicalImageModel;
  provider: ImageProviderName;
  timestamp: number;
  estimatedCost: number;
  costCurrency: "USD";
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  seed?: number;
  inference_steps?: number;
}

export interface ProviderGenerationOutput {
  imageBytes: Uint8Array;
  model: CanonicalImageModel;
  provider: ImageProviderName;
  estimatedCostUsd: number;
  metadata: ProviderImageMetadata;
}

export interface ProviderAttemptFailure {
  model: CanonicalImageModel;
  error: string;
}

export type FallbackGenerationResult =
  | ({
      ok: true;
      attempts: ProviderAttemptFailure[];
    } & ProviderGenerationOutput)
  | {
      ok: false;
      error: string;
      safetyBlocked: boolean;
      attempts: ProviderAttemptFailure[];
    };

const CANONICAL_MODEL_SET = new Set<string>(CANONICAL_IMAGE_MODELS);

function isNonEmptyString(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function normalizeImageModel(
  model: string | undefined | null,
): CanonicalImageModel | null {
  if (!model) {
    return null;
  }
  const trimmed = model.trim();
  if (CANONICAL_MODEL_SET.has(trimmed)) {
    return trimmed as CanonicalImageModel;
  }
  if (trimmed in LEGACY_IMAGE_MODEL_ALIASES) {
    return LEGACY_IMAGE_MODEL_ALIASES[trimmed as LegacyImageModel];
  }
  return null;
}

export function getProviderName(model: CanonicalImageModel): ImageProviderName {
  if (model.startsWith("google/")) {
    return "google";
  }
  if (model.startsWith("fal/")) {
    return "fal";
  }
  return "openai";
}

export function parseProviderOrder(
  raw: string | undefined,
): CanonicalImageModel[] {
  if (!raw || raw.trim().length === 0) {
    return [...DEFAULT_PROVIDER_ORDER];
  }

  const seen = new Set<CanonicalImageModel>();
  const parsed: CanonicalImageModel[] = [];

  for (const segment of raw.split(",")) {
    const normalized = normalizeImageModel(segment);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      parsed.push(normalized);
    }
  }

  return parsed.length > 0 ? parsed : [...DEFAULT_PROVIDER_ORDER];
}

export function parseMaxImageCostUsd(raw: string | undefined): number {
  const trimmed = raw?.trim() ?? "";
  return /^\d+(\.\d+)?$/.test(trimmed)
    ? Number(trimmed)
    : DEFAULT_MAX_IMAGE_COST_USD;
}

export function isWithinImageCostCeiling(
  model: CanonicalImageModel,
  env: ProviderEnv,
): boolean {
  return (
    IMAGE_MODEL_COST_USD[model] <= parseMaxImageCostUsd(env.MAX_IMAGE_COST_USD)
  );
}

export function isProviderConfigured(
  model: CanonicalImageModel,
  env: ProviderEnv,
): boolean {
  const provider = getProviderName(model);
  switch (provider) {
    case "google":
      return resolveGoogleApiKey(env) !== undefined;
    case "fal":
      return isNonEmptyString(env.FAL_KEY);
    case "openai":
      return isNonEmptyString(env.OPENAI_API_KEY);
  }
}

export function getMissingProviderKeyMessage(
  model: CanonicalImageModel,
): string {
  const provider = getProviderName(model);
  switch (provider) {
    case "google":
      return "GEMINI_API_KEY, GOOGLE_GENAI_API_KEY or GOOGLE_AI_API_KEY not configured";
    case "fal":
      return "FAL_KEY not configured";
    case "openai":
      return "OPENAI_API_KEY not configured";
  }
}

export function resolveAvailableProviderChain(options: {
  preferredModel?: string | null;
  env: ProviderEnv;
}): CanonicalImageModel[] {
  const configuredOrder = parseProviderOrder(options.env.IMAGE_PROVIDER_ORDER);
  const preferred = normalizeImageModel(options.preferredModel);

  const candidates: CanonicalImageModel[] = [];
  const seen = new Set<CanonicalImageModel>();

  if (preferred) {
    candidates.push(preferred);
    seen.add(preferred);
  }

  for (const model of configuredOrder) {
    if (!seen.has(model)) {
      candidates.push(model);
      seen.add(model);
    }
  }

  return candidates.filter(
    (model) =>
      isProviderConfigured(model, options.env) &&
      isWithinImageCostCeiling(model, options.env),
  );
}

export function getProviderModelsStatus(env: ProviderEnv): {
  models: Array<{
    id: CanonicalImageModel;
    name: string;
    available: boolean;
    error?: string;
  }>;
  defaultModel: CanonicalImageModel;
} {
  const configuredOrder = parseProviderOrder(env.IMAGE_PROVIDER_ORDER);
  const defaultModel = configuredOrder[0] ?? DEFAULT_IMAGE_MODEL;

  const models = PROVIDER_MODEL_CATALOG.map((descriptor) => {
    const error = !isProviderConfigured(descriptor.id, env)
      ? getMissingProviderKeyMessage(descriptor.id)
      : !isWithinImageCostCeiling(descriptor.id, env)
        ? "Estimated cost exceeds MAX_IMAGE_COST_USD"
        : undefined;
    return {
      id: descriptor.id,
      name: descriptor.name,
      available: error === undefined,
      error,
    };
  });

  return {
    models,
    defaultModel,
  };
}

export function normalizeCacheText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export async function computeImageCacheKey(
  questionText: string,
  prompt: string,
  model: AcceptedImageModel,
  {
    lens = DEFAULT_COMEDY_LENS,
    workSafeStrict = false,
  }: { lens?: ComedyLens; workSafeStrict?: boolean } = {},
): Promise<string> {
  const canonicalModel = normalizeImageModel(model) ?? DEFAULT_IMAGE_MODEL;
  const payload = JSON.stringify([
    normalizeCacheText(questionText),
    normalizeCacheText(prompt),
    canonicalModel,
    lens,
    workSafeStrict,
  ]);

  const encoded = new TextEncoder().encode(payload);
  const digestBuffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digestBuffer);

  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export interface ProviderFallbackOptions {
  signal?: AbortSignal;
  cooldown?: Set<CanonicalImageModel>;
}

export async function executeWithProviderFallback(
  chain: readonly CanonicalImageModel[],
  executeProvider: (
    model: CanonicalImageModel,
  ) => Promise<ProviderGenerationOutput>,
  { signal, cooldown }: ProviderFallbackOptions = {},
): Promise<FallbackGenerationResult> {
  if (chain.length === 0) {
    return {
      ok: false,
      error: NO_PROVIDERS_AVAILABLE_MESSAGE,
      safetyBlocked: false,
      attempts: [],
    };
  }

  const attempts: ProviderAttemptFailure[] = [];

  for (const model of chain) {
    if (signal?.aborted) {
      break;
    }
    if (cooldown?.has(model)) {
      continue;
    }
    try {
      const output = await executeProvider(model);
      return {
        ok: true,
        ...output,
        attempts,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown provider error";
      attempts.push({ model, error: message });
      if (error instanceof ImageSafetyBlockError) {
        return {
          ok: false,
          error: SAFETY_BLOCK_MESSAGE,
          safetyBlocked: true,
          attempts,
        };
      }
      if (shouldCooldownProvider(error)) {
        cooldown?.add(model);
      }
    }
  }

  const summary =
    attempts.map((attempt) => `${attempt.model}: ${attempt.error}`).join("; ") ||
    "every provider is cooling down";

  return {
    ok: false,
    error: signal?.aborted
      ? `Image generation ran out of time (${summary})`
      : `All configured image providers failed (${summary})`,
    safetyBlocked: false,
    attempts,
  };
}
