"use node";

import { internalAction } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  acceptedImageModelValidator,
  DEFAULT_IMAGE_MODEL,
  normalizeImageModel,
  parseProviderOrder,
} from "./generate/providers";
import type { GenerationSummary } from "./generate/generate";

// Generate AI images using the configured provider pipeline (Gemini, Fal.ai, OpenAI)
export const generateAIImages = internalAction({
  args: {
    roundId: v.id("rounds"),
    model: v.optional(acceptedImageModelValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const normalizedModel = normalizeImageModel(args.model) ?? undefined;
    console.log(
      `[generateAIImages] Starting round ${args.roundId} (model=${normalizedModel ?? "env/default"})`,
    );

    const prompts = await ctx.runQuery(internal.game.getPromptsForRound, {
      roundId: args.roundId,
    });

    if (prompts.length === 0) {
      console.error(
        `[generateAIImages] No prompts found for round ${args.roundId}. Cannot generate images.`,
      );
      await ctx.runMutation(internal.game.markGenerationFailed, {
        roundId: args.roundId,
        error: "No prompts found for round. Cannot generate images.",
      });
      return null;
    }

    try {
      const summary: GenerationSummary = await ctx.runAction(
        internal.generate.generate.generateDecoratedImages,
        {
          roundId: args.roundId,
          model: normalizedModel,
        },
      );

      if (summary.quotaError) {
        await ctx.runMutation(internal.game.markGenerationFailed, {
          roundId: args.roundId,
          error: summary.quotaError,
        });
      } else if (summary.succeeded === 0 && summary.failed > 0) {
        await ctx.runMutation(internal.game.markGenerationFailed, {
          roundId: args.roundId,
          error: "All image generation providers failed for this round.",
        });
      } else {
        await ctx.runMutation(internal.game.markGenerationComplete, {
          roundId: args.roundId,
        });
      }
    } catch (error) {
      console.error(
        `[generateAIImages] Error in generation for round ${args.roundId}:`,
        error,
      );
      await ctx.runMutation(internal.game.markGenerationFailed, {
        roundId: args.roundId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }

    return null;
  },
});

type TestImageResult = {
  success: boolean;
  imageUrl?: string;
  error?: string;
  model: string;
};

export const testImageGeneration = internalAction({
  args: {
    prompt: v.string(),
    model: v.optional(acceptedImageModelValidator),
  },
  returns: v.object({
    success: v.boolean(),
    imageUrl: v.optional(v.string()),
    error: v.optional(v.string()),
    model: v.string(),
  }),
  handler: async (ctx, { prompt, model }): Promise<TestImageResult> => {
    const requestedModel =
      normalizeImageModel(model) ??
      parseProviderOrder(process.env.IMAGE_PROVIDER_ORDER)[0] ??
      DEFAULT_IMAGE_MODEL;

    try {
      const result: {
        success: boolean;
        imageUrl?: string;
        error?: string;
        metadata?: {
          model: string;
          provider: string;
          timestamp: number;
          estimatedCostUsd: number;
        };
      } = await ctx.runAction(internal.generate.generate.testGeneration, {
        prompt,
        model: requestedModel,
      });

      return {
        success: result.success,
        imageUrl: result.imageUrl,
        error: result.error,
        model: result.metadata?.model ?? requestedModel,
      };
    } catch (error) {
      console.error(`[testImageGeneration] Test failed:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        model: requestedModel,
      };
    }
  },
});

type ModelStatusResult = {
  models: Array<{
    id: string;
    name: string;
    available: boolean;
    error?: string;
  }>;
  defaultModel: string;
};

export const getAIModelStatus = internalAction({
  args: {},
  returns: v.object({
    models: v.array(
      v.object({
        id: v.string(),
        name: v.string(),
        available: v.boolean(),
        error: v.optional(v.string()),
      }),
    ),
    defaultModel: v.string(),
  }),
  handler: async (ctx): Promise<ModelStatusResult> => {
    try {
      const status: ModelStatusResult = await ctx.runAction(
        internal.generate.generate.getGenerationStatus,
        {},
      );
      return status;
    } catch (error) {
      console.error(`[getAIModelStatus] Error checking model status:`, error);
      return {
        models: [],
        defaultModel: DEFAULT_IMAGE_MODEL,
      };
    }
  },
});
