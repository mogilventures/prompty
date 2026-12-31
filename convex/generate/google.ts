"use node";

import { GoogleGenAI, Modality } from "@google/genai";
import { createEnhancedPrompt } from "./lib";
import {
  IMAGE_MODEL_COST_USD,
  ImageSafetyBlockError,
  resolveGoogleApiKey,
  type ProviderGenerationOutput,
} from "./providers";

export const GOOGLE_GEMINI_MODEL_ID = "google/gemini-2.5-flash-image" as const;
const GEMINI_API_MODEL = "gemini-2.5-flash-image";

const INPUT_COST_PER_TOKEN = 0.3 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 30.0 / 1_000_000;
const DEFAULT_GEMINI_IMAGE_COST_USD =
  IMAGE_MODEL_COST_USD[GOOGLE_GEMINI_MODEL_ID];
const SAFETY_FINISH_REASONS = new Set<string>([
  "SAFETY",
  "IMAGE_SAFETY",
  "IMAGE_PROHIBITED_CONTENT",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
]);

export async function generateWithGoogle(
  prompt: string,
  questionText: string,
  { signal, directedPrompt }: { signal?: AbortSignal; directedPrompt?: string } = {},
): Promise<ProviderGenerationOutput> {
  const apiKey = resolveGoogleApiKey(process.env);
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY, GOOGLE_GENAI_API_KEY or GOOGLE_AI_API_KEY is not set. Please configure your Convex environment variables.",
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  const genResponse = await ai.models.generateContent({
    model: GEMINI_API_MODEL,
    contents: directedPrompt ?? createEnhancedPrompt(questionText, prompt),
    config: {
      responseModalities: [Modality.IMAGE],
      abortSignal: signal,
    },
  });

  const usage = genResponse.usageMetadata;
  const promptTokenCount = usage?.promptTokenCount;
  const candidatesTokenCount = usage?.candidatesTokenCount;
  const totalTokenCount = usage?.totalTokenCount;

  const computedCost =
    usage && (promptTokenCount || candidatesTokenCount)
      ? (promptTokenCount ?? 0) * INPUT_COST_PER_TOKEN +
        (candidatesTokenCount ?? 0) * OUTPUT_COST_PER_TOKEN
      : DEFAULT_GEMINI_IMAGE_COST_USD;

  const candidates = genResponse.candidates ?? [];
  if (candidates.length === 0) {
    const blockReason = genResponse.promptFeedback?.blockReason;
    const message = `Gemini returned no image candidates (${blockReason ?? "no reason given"})`;
    throw blockReason ? new ImageSafetyBlockError(message) : new Error(message);
  }

  const finishReason = candidates[0].finishReason ?? "UNKNOWN";
  if (SAFETY_FINISH_REASONS.has(finishReason)) {
    throw new ImageSafetyBlockError(
      `Gemini blocked the image (finishReason=${finishReason})`,
    );
  }

  const parts = candidates[0].content?.parts ?? [];
  let b64Out: string | null = null;

  for (const part of parts) {
    if (part.inlineData?.data) {
      b64Out = part.inlineData.data;
      break;
    }
  }

  if (!b64Out) {
    throw new Error(
      `Gemini response did not include image data (finishReason=${finishReason})`,
    );
  }

  return {
    imageBytes: Buffer.from(b64Out, "base64"),
    model: GOOGLE_GEMINI_MODEL_ID,
    provider: "google",
    estimatedCostUsd: computedCost,
    metadata: {
      model: GOOGLE_GEMINI_MODEL_ID,
      provider: "google",
      promptTokenCount,
      candidatesTokenCount,
      totalTokenCount,
      estimatedCost: computedCost,
      costCurrency: "USD",
      timestamp: Date.now(),
    },
  };
}
