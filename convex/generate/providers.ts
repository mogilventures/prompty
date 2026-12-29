/**
 * Image generation provider registry, fallback chain resolution, and cache key hashing.
 *
 * Pure module (no Node-only built-ins) so it can be imported by Convex V8 modules,
 * Convex Node actions, schema validators, and edge-runtime/node tests.
 */
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";

export const CANONICAL_IMAGE_MODELS = [
  "google/gemini-2.5-flash-image",
  "fal/flux-schnell",
  "openai/dall-e-3",
  "openai/gpt-4o-vision-edit",
] as const;

export type CanonicalImageModel = (typeof CANONICAL_IMAGE_MODELS)[number];

export const LEGACY_IMAGE_MODEL_ALIASES = {
  "google/gemini-3-pro-image-preview": "google/gemini-2.5-flash-image",
} as const satisfies Record<string, CanonicalImageModel>;

export type LegacyImageModel = keyof typeof LEGACY_IMAGE_MODEL_ALIASES;
export type AcceptedImageModel = CanonicalImageModel | LegacyImageModel;

export type ImageProviderName = "google" | "fal" | "openai";

export const DEFAULT_IMAGE_MODEL: CanonicalImageModel = "fal/flux-schnell";

export const DEFAULT_PROVIDER_ORDER: readonly CanonicalImageModel[] = [
  "fal/flux-schnell",
  "google/gemini-2.5-flash-image",
] as const;

export const IMAGE_MODEL_COST_USD: Readonly<
  Record<CanonicalImageModel, number>
> = {
  "fal/flux-schnell": 0.003,
  "google/gemini-2.5-flash-image": 0.039,
  "openai/dall-e-3": 0.04,
  "openai/gpt-4o-vision-edit": 0.018,
};

export const DEFAULT_MAX_IMAGE_COST_USD = 0.04;

export const SAFETY_BLOCK_MESSAGE =
  "The image safety filter blocked this prompt. Try a different idea.";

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
);

export interface ProviderEnv {
  GEMINI_API_KEY?: string;
  GOOGLE_GENAI_API_KEY?: string;
  FAL_KEY?: string;
  OPENAI_API_KEY?: string;
  IMAGE_PROVIDER_ORDER?: string;
  MAX_IMAGE_COST_USD?: string;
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
    id: "openai/dall-e-3",
    name: "OpenAI DALL-E 3",
    provider: "openai",
  },
  {
    id: "openai/gpt-4o-vision-edit",
    name: "OpenAI GPT-4o Vision (Image Edit)",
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
  revisedPrompt?: string;
  useImageEdit?: boolean;
  inference_steps?: number;
}

export interface ProviderGenerationOutput {
  url: string;
  storageId: Id<"_storage">;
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
      attempts: ProviderAttemptFailure[];
    };

const CANONICAL_MODEL_SET = new Set<string>(CANONICAL_IMAGE_MODELS);

function isNonEmptyString(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Normalize a canonical or legacy model ID to its canonical identifier.
 * Returns `null` when the model string is unrecognized.
 */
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

/**
 * Parse a comma-separated `IMAGE_PROVIDER_ORDER` value into a deduplicated list
 * of canonical model IDs, falling back to `DEFAULT_PROVIDER_ORDER` when unset
 * or when no valid entries are present.
 */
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
      return (
        isNonEmptyString(env.GEMINI_API_KEY) ||
        isNonEmptyString(env.GOOGLE_GENAI_API_KEY)
      );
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
      return "GEMINI_API_KEY not configured";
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

/**
 * Normalize text fields for deterministic image cache keys.
 */
export function normalizeCacheText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Compute a deterministic SHA-256 hex digest for `(questionText, prompt, model)`.
 */
export async function computeImageCacheKey(
  questionText: string,
  prompt: string,
  model: AcceptedImageModel,
): Promise<string> {
  const canonicalModel = normalizeImageModel(model) ?? DEFAULT_IMAGE_MODEL;
  const payload = JSON.stringify([
    normalizeCacheText(questionText),
    normalizeCacheText(prompt),
    canonicalModel,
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

export async function executeWithProviderFallback(
  chain: readonly CanonicalImageModel[],
  executeProvider: (
    model: CanonicalImageModel,
  ) => Promise<ProviderGenerationOutput>,
): Promise<FallbackGenerationResult> {
  if (chain.length === 0) {
    return {
      ok: false,
      error:
        "No image generation providers are available. Set FAL_KEY or GEMINI_API_KEY and check MAX_IMAGE_COST_USD.",
      attempts: [],
    };
  }

  const attempts: ProviderAttemptFailure[] = [];

  for (const model of chain) {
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
        return { ok: false, error: SAFETY_BLOCK_MESSAGE, attempts };
      }
    }
  }

  const summary = attempts
    .map((attempt) => `${attempt.model}: ${attempt.error}`)
    .join("; ");

  return {
    ok: false,
    error: `All configured image providers failed (${summary})`,
    attempts,
  };
}
