"use node";

import type { Id } from "../_generated/dataModel";
import { createEnhancedPrompt, resizeAndConvertToWebp } from "./lib";
import type { ProviderGenerationOutput } from "./providers";

export const FAL_FLUX_SCHNELL_ENDPOINT =
  "https://fal.run/fal-ai/flux/schnell";
export const FAL_FLUX_SCHNELL_MODEL = "fal/flux-schnell" as const;
export const FAL_FLUX_SCHNELL_INFERENCE_STEPS = 4;
export const FAL_FLUX_SCHNELL_COST_USD = 0.003;

export interface FalStoragePort {
  store: (blob: Blob) => Promise<Id<"_storage">>;
  getUrl: (id: Id<"_storage">) => Promise<string | null>;
}

export interface FalGenerationDeps {
  apiKey?: string;
  fetchFn?: typeof fetch;
  convertToWebp?: (input: Buffer) => Promise<Buffer>;
  now?: () => number;
}

export interface FalFluxRequestBody {
  prompt: string;
  image_size: "square_hd";
  num_inference_steps: number;
  num_images: 1;
  enable_safety_checker: true;
}

export interface ParsedFalFluxResponse {
  imageUrl: string;
  seed?: number;
  contentType?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildFalFluxRequestBody(
  questionText: string,
  prompt: string,
): FalFluxRequestBody {
  return {
    prompt: createEnhancedPrompt(questionText, prompt),
    image_size: "square_hd",
    num_inference_steps: FAL_FLUX_SCHNELL_INFERENCE_STEPS,
    num_images: 1,
    enable_safety_checker: true,
  };
}

/**
 * Runtime-validate a JSON response from Fal.ai Flux Schnell.
 */
export function parseFalFluxResponse(payload: unknown): ParsedFalFluxResponse {
  if (!isRecord(payload)) {
    throw new Error("Fal.ai response must be a JSON object");
  }

  const nsfwFlags = payload.has_nsfw_concepts;
  if (Array.isArray(nsfwFlags) && nsfwFlags[0] === true) {
    throw new Error("Fal.ai safety checker blocked the generated image");
  }

  const images = payload.images;
  if (!Array.isArray(images) || images.length === 0) {
    throw new Error("Fal.ai response did not include any images");
  }

  const firstImage = images[0];
  if (!isRecord(firstImage) || typeof firstImage.url !== "string") {
    throw new Error("Fal.ai image entry is missing a valid URL");
  }

  const imageUrl = firstImage.url.trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw new Error("Fal.ai returned an invalid image URL");
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("Fal.ai returned an invalid image URL");
  }

  const seed = typeof payload.seed === "number" ? payload.seed : undefined;
  const contentType =
    typeof firstImage.content_type === "string"
      ? firstImage.content_type
      : undefined;

  return {
    imageUrl,
    seed,
    contentType,
  };
}

/**
 * Generate a 1024x1024 image with Fal.ai Flux Schnell and persist it to Convex Storage as WebP.
 */
export async function generateWithFal(
  ctx: { storage: FalStoragePort },
  prompt: string,
  questionText: string,
  deps: FalGenerationDeps = {},
): Promise<ProviderGenerationOutput> {
  const apiKey = (deps.apiKey ?? process.env.FAL_KEY)?.trim();
  if (!apiKey) {
    throw new Error(
      "FAL_KEY is not set. Please configure your Convex environment variables.",
    );
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const convertToWebp = deps.convertToWebp ?? resizeAndConvertToWebp;
  const now = deps.now ?? Date.now;

  const requestBody = buildFalFluxRequestBody(questionText, prompt);

  const response = await fetchFn(FAL_FLUX_SCHNELL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(45_000),
  });

  if (!response.ok) {
    let detail = response.statusText || "request failed";
    try {
      const errorText = (await response.text()).trim();
      if (errorText.length > 0) {
        detail = errorText.slice(0, 200);
      }
    } catch {
      // Ignore secondary body read errors; status code is already captured.
    }
    throw new Error(`Fal.ai API error (${response.status}): ${detail}`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Fal.ai API returned invalid JSON");
  }

  const parsed = parseFalFluxResponse(payload);

  const imageResponse = await fetchFn(parsed.imageUrl, {
    signal: AbortSignal.timeout(45_000),
  });
  if (!imageResponse.ok) {
    throw new Error(
      `Failed to download image from Fal.ai (${imageResponse.status} ${imageResponse.statusText})`,
    );
  }

  const rawBytes = await imageResponse.arrayBuffer();
  const webpBuffer = await convertToWebp(Buffer.from(rawBytes));
  const webpBlob = new Blob([new Uint8Array(webpBuffer)], {
    type: "image/webp",
  });

  const storageId = await ctx.storage.store(webpBlob);
  const url = await ctx.storage.getUrl(storageId);
  if (!url) {
    throw new Error("Failed to get storage URL after Fal.ai upload");
  }

  const timestamp = now();

  return {
    url,
    storageId,
    model: FAL_FLUX_SCHNELL_MODEL,
    provider: "fal",
    estimatedCostUsd: FAL_FLUX_SCHNELL_COST_USD,
    metadata: {
      model: FAL_FLUX_SCHNELL_MODEL,
      provider: "fal",
      seed: parsed.seed,
      inference_steps: FAL_FLUX_SCHNELL_INFERENCE_STEPS,
      estimatedCost: FAL_FLUX_SCHNELL_COST_USD,
      costCurrency: "USD",
      timestamp,
    },
  };
}
