"use node";

import type { Id } from "../_generated/dataModel";
import OpenAI, { toFile } from "openai";
import {
  createBaseImageFromPrompt,
  createEnhancedPrompt,
  resizeAndConvertToWebp,
} from "./lib";
import {
  IMAGE_MODEL_COST_USD,
  ImageSafetyBlockError,
  type ProviderGenerationOutput,
} from "./providers";

function rethrowOpenAIError(error: unknown): never {
  if (
    error instanceof OpenAI.APIError &&
    (error.code === "content_policy_violation" ||
      error.code === "moderation_blocked")
  ) {
    throw new ImageSafetyBlockError(error.message);
  }
  throw error;
}

export interface OpenAIStoragePort {
  store: (blob: Blob) => Promise<Id<"_storage">>;
  getUrl: (id: Id<"_storage">) => Promise<string | null>;
}

export async function generateWithOpenAI(
  ctx: { storage: OpenAIStoragePort },
  prompt: string,
  questionText: string,
  useImageEdit = false,
): Promise<ProviderGenerationOutput> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Please configure your Convex environment variables.",
    );
  }

  const openai = new OpenAI({ apiKey });
  let imageUrl: string | undefined;
  let revisedPrompt: string | undefined;

  if (useImageEdit) {
    const baseImageBuffer = await createBaseImageFromPrompt(
      `${questionText} ${prompt}`,
      512,
      512,
    );
    const file = await toFile(baseImageBuffer, "base_image.png", {
      type: "image/png",
    });

    const editResponse = await openai.images
      .edit({
        image: file,
        prompt: createEnhancedPrompt(questionText, prompt),
        n: 1,
        size: "512x512",
      })
      .catch(rethrowOpenAIError);

    const first = editResponse.data?.[0];
    imageUrl = first?.url;
    if (!imageUrl) {
      throw new Error("No image URL returned from OpenAI image edit");
    }
  } else {
    const dalleResponse = await openai.images
      .generate({
        model: "dall-e-3",
        prompt: createEnhancedPrompt(questionText, prompt),
        n: 1,
        size: "1024x1024",
        quality: "standard",
        style: "vivid",
      })
      .catch(rethrowOpenAIError);

    const first = dalleResponse.data?.[0];
    imageUrl = first?.url;
    revisedPrompt = first?.revised_prompt;
    if (!imageUrl) {
      throw new Error("No image URL returned from OpenAI DALL-E 3");
    }
  }

  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to download image from OpenAI (${response.status} ${response.statusText})`,
    );
  }

  const buffer = await response.arrayBuffer();
  const webpBuffer = await resizeAndConvertToWebp(Buffer.from(buffer));
  const webpBlob = new Blob([new Uint8Array(webpBuffer)], {
    type: "image/webp",
  });

  const storageId = await ctx.storage.store(webpBlob);
  const url = await ctx.storage.getUrl(storageId);
  if (!url) {
    throw new Error("Failed to get storage URL after OpenAI upload");
  }

  const model = useImageEdit
    ? ("openai/gpt-4o-vision-edit" as const)
    : ("openai/dall-e-3" as const);
  const estimatedCostUsd = IMAGE_MODEL_COST_USD[model];

  return {
    url,
    storageId,
    model,
    provider: "openai",
    estimatedCostUsd,
    metadata: {
      model,
      provider: "openai",
      revisedPrompt,
      useImageEdit,
      estimatedCost: estimatedCostUsd,
      costCurrency: "USD",
      timestamp: Date.now(),
    },
  };
}
