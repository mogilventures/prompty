"use node";

import { createEnhancedPrompt } from "./lib";
import {
  IMAGE_MODEL_COST_USD,
  ImageSafetyBlockError,
  ProviderHttpError,
  type ProviderGenerationOutput,
} from "./providers";

export const FAL_FLUX_SCHNELL_ENDPOINT =
  "https://fal.run/fal-ai/flux/schnell";
export const FAL_FLUX_SCHNELL_MODEL = "fal/flux-schnell" as const;
export const FAL_FLUX_SCHNELL_INFERENCE_STEPS = 4;
export const FAL_FLUX_SCHNELL_COST_USD =
  IMAGE_MODEL_COST_USD[FAL_FLUX_SCHNELL_MODEL];

const FAL_REQUEST_TIMEOUT_MS = 45_000;

export interface FalGenerationDeps {
  apiKey?: string;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  directedPrompt?: string;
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
  directedPrompt?: string,
): FalFluxRequestBody {
  return {
    prompt: directedPrompt ?? createEnhancedPrompt(questionText, prompt),
    image_size: "square_hd",
    num_inference_steps: FAL_FLUX_SCHNELL_INFERENCE_STEPS,
    num_images: 1,
    enable_safety_checker: true,
  };
}

export function parseFalFluxResponse(payload: unknown): ParsedFalFluxResponse {
  if (!isRecord(payload)) {
    throw new Error("Fal.ai response must be a JSON object");
  }

  const nsfwFlags = payload.has_nsfw_concepts;
  if (Array.isArray(nsfwFlags) && nsfwFlags[0] === true) {
    throw new ImageSafetyBlockError(
      "Fal.ai safety checker blocked the generated image",
    );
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

export async function generateWithFal(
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
  const signal = deps.signal ?? AbortSignal.timeout(FAL_REQUEST_TIMEOUT_MS);
  const now = deps.now ?? Date.now;

  const requestBody = buildFalFluxRequestBody(
    questionText,
    prompt,
    deps.directedPrompt,
  );

  const response = await fetchFn(FAL_FLUX_SCHNELL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
    signal,
  });

  if (!response.ok) {
    const errorText = (await response.text().catch(() => "")).trim();
    const detail =
      errorText.slice(0, 200) || response.statusText || "request failed";
    const message = `Fal.ai API error (${response.status}): ${detail}`;
    if (errorText.includes("content_policy_violation")) {
      throw new ImageSafetyBlockError(message);
    }
    throw new ProviderHttpError(message, response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Fal.ai API returned invalid JSON");
  }

  const parsed = parseFalFluxResponse(payload);

  const imageResponse = await fetchFn(parsed.imageUrl, { signal });
  if (!imageResponse.ok) {
    throw new Error(
      `Failed to download image from Fal.ai (${imageResponse.status} ${imageResponse.statusText})`,
    );
  }

  const imageBytes = new Uint8Array(await imageResponse.arrayBuffer());
  const timestamp = now();

  return {
    imageBytes,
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
