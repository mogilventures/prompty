"use node";

import type { Id } from "../_generated/dataModel";
import { GoogleGenAI, Modality } from "@google/genai";
import { resizeAndConvertToWebp } from "./lib";
import type { ProviderGenerationOutput } from "./providers";

export const GOOGLE_GEMINI_MODEL_ID = "google/gemini-2.5-flash-image" as const;
const GEMINI_API_MODEL = "gemini-2.5-flash-image";

// Public Gemini 2.5 Flash Image pricing: $0.30 / 1M input tokens, $30.00 / 1M output tokens (~1290 tokens ≈ $0.039/image).
const INPUT_COST_PER_TOKEN = 0.3 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 30.0 / 1_000_000;
const DEFAULT_GEMINI_IMAGE_COST_USD = 0.039;

export interface GoogleStoragePort {
  store: (blob: Blob) => Promise<Id<"_storage">>;
  getUrl: (id: Id<"_storage">) => Promise<string | null>;
}

export function buildGoogleImagePrompt(
  questionText: string,
  prompt: string,
): string {
  return [
    `Create a single vivid, high-detail square illustration that faithfully depicts: "${questionText} ${prompt}".`,
    "Prioritize comedic clarity, expressive characters, vibrant lighting, and faithful depiction of the prompt.",
    "Do not include watermarks or UI borders.",
  ].join(" ");
}

/**
 * Generate an image directly via Gemini text-to-image (no SVG base image workaround).
 * Propagates all errors so the orchestrator can fall back cleanly to Fal.ai or OpenAI.
 */
export async function generateWithGoogle(
  ctx: { storage: GoogleStoragePort },
  prompt: string,
  questionText: string,
): Promise<ProviderGenerationOutput> {
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENAI_API_KEY?.trim() ||
    "";
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY or GOOGLE_GENAI_API_KEY is not set. Please configure your Convex environment variables.",
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const generationPrompt = buildGoogleImagePrompt(questionText, prompt);

  const genResponse = await ai.models.generateContent({
    model: GEMINI_API_MODEL,
    contents: generationPrompt,
    config: {
      responseModalities: [Modality.IMAGE],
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
    throw new Error(
      `Gemini returned no image candidates (${blockReason || "safety filter"})`,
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
    const finishReason = candidates[0].finishReason ?? "UNKNOWN";
    throw new Error(
      `Gemini response did not include image data (finishReason=${finishReason})`,
    );
  }

  const outBytes = Buffer.from(b64Out, "base64");
  const webpBuffer = await resizeAndConvertToWebp(outBytes);
  const webpBlob = new Blob([new Uint8Array(webpBuffer)], {
    type: "image/webp",
  });

  const storageId = await ctx.storage.store(webpBlob);
  const url = await ctx.storage.getUrl(storageId);
  if (!url) {
    throw new Error("Failed to get storage URL after Gemini upload");
  }

  return {
    url,
    storageId,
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
