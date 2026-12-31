"use node";

import OpenAI from "openai";
import { createEnhancedPrompt } from "./lib";
import {
  IMAGE_MODEL_COST_USD,
  ImageSafetyBlockError,
  type ProviderGenerationOutput,
} from "./providers";

export const OPENAI_IMAGE_MODEL_ID = "openai/gpt-image-2.5-flare" as const;
const OPENAI_API_MODEL = "gpt-image-2.5-flare";

const INPUT_COST_PER_TOKEN = 5 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 30 / 1_000_000;

const SAFETY_ERROR_IDENTIFIERS = new Set<string | null | undefined>([
  "content_policy_violation",
  "moderation_blocked",
  "image_generation_user_error",
]);

function rethrowOpenAIError(error: unknown): never {
  if (
    error instanceof OpenAI.APIError &&
    (SAFETY_ERROR_IDENTIFIERS.has(error.code) ||
      SAFETY_ERROR_IDENTIFIERS.has(error.type))
  ) {
    throw new ImageSafetyBlockError(error.message);
  }
  throw error;
}

function estimateCostUsd(usage: OpenAI.ImagesResponse.Usage | undefined): number {
  const cost = usage
    ? usage.input_tokens * INPUT_COST_PER_TOKEN +
      usage.output_tokens * OUTPUT_COST_PER_TOKEN
    : NaN;
  return Number.isFinite(cost)
    ? cost
    : IMAGE_MODEL_COST_USD[OPENAI_IMAGE_MODEL_ID];
}

export async function generateWithOpenAI(
  prompt: string,
  questionText: string,
  {
    signal,
    timeoutMs,
    directedPrompt,
  }: { signal?: AbortSignal; timeoutMs?: number; directedPrompt?: string } = {},
): Promise<ProviderGenerationOutput> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Please configure your Convex environment variables.",
    );
  }

  const openai = new OpenAI({ apiKey, maxRetries: 0 });
  const response = await openai.images
    .generate(
      {
        model: OPENAI_API_MODEL,
        prompt: directedPrompt ?? createEnhancedPrompt(questionText, prompt),
        n: 1,
        size: "1024x1024",
        quality: "low",
        output_format: "png",
      },
      { signal, ...(timeoutMs !== undefined ? { timeout: timeoutMs } : {}) },
    )
    .catch(rethrowOpenAIError);

  const b64 = response.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error("OpenAI response did not include image data");
  }

  const estimatedCostUsd = estimateCostUsd(response.usage);

  return {
    imageBytes: Buffer.from(b64, "base64"),
    model: OPENAI_IMAGE_MODEL_ID,
    provider: "openai",
    estimatedCostUsd,
    metadata: {
      model: OPENAI_IMAGE_MODEL_ID,
      provider: "openai",
      promptTokenCount: response.usage?.input_tokens,
      candidatesTokenCount: response.usage?.output_tokens,
      totalTokenCount: response.usage?.total_tokens,
      estimatedCost: estimatedCostUsd,
      costCurrency: "USD",
      timestamp: Date.now(),
    },
  };
}
