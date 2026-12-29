"use node";

import { internalAction, type ActionCtx } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { generateWithGoogle } from "./google";
import { generateWithFal } from "./fal";
import { generateWithOpenAI } from "./openai";
import { sanitizePrompt } from "./lib";
import {
  acceptedImageModelValidator,
  computeImageCacheKey,
  DEFAULT_IMAGE_MODEL,
  executeWithProviderFallback,
  getProviderModelsStatus,
  getProviderName,
  normalizeImageModel,
  parseProviderOrder,
  resolveAvailableProviderChain,
  type CanonicalImageModel,
  type ProviderEnv,
  type ProviderGenerationOutput,
} from "./providers";
import { getQuotaLimitsConfig, getUtcDayKey } from "../lib/quota";
import {
  assertModeratedPromptPair,
  moderatePromptText,
} from "../lib/moderation";

export const MAX_CONCURRENT_GENERATIONS = 6;

function readProviderEnv(): ProviderEnv {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_GENAI_API_KEY: process.env.GOOGLE_GENAI_API_KEY,
    FAL_KEY: process.env.FAL_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    IMAGE_PROVIDER_ORDER: process.env.IMAGE_PROVIDER_ORDER,
    MAX_IMAGE_COST_USD: process.env.MAX_IMAGE_COST_USD,
  };
}

async function dispatchProvider(
  ctx: ActionCtx,
  model: CanonicalImageModel,
  prompt: string,
  questionText: string,
): Promise<ProviderGenerationOutput> {
  switch (model) {
    case "google/gemini-2.5-flash-image":
      return await generateWithGoogle(ctx, prompt, questionText);
    case "fal/flux-schnell":
      return await generateWithFal(ctx, prompt, questionText);
    case "openai/dall-e-3":
      return await generateWithOpenAI(ctx, prompt, questionText, false);
    case "openai/gpt-4o-vision-edit":
      return await generateWithOpenAI(ctx, prompt, questionText, true);
  }
}

function buildCacheCandidateOrder(
  preferredModel: CanonicalImageModel | null,
  configuredOrder: readonly CanonicalImageModel[],
): CanonicalImageModel[] {
  const result: CanonicalImageModel[] = [];
  const seen = new Set<CanonicalImageModel>();

  if (preferredModel) {
    result.push(preferredModel);
    seen.add(preferredModel);
  }
  for (const model of configuredOrder) {
    if (!seen.has(model)) {
      result.push(model);
      seen.add(model);
    }
  }
  return result;
}

const generationSummaryValidator = v.object({
  succeeded: v.number(),
  failed: v.number(),
  cacheHits: v.number(),
  quotaBlocked: v.number(),
  quotaError: v.optional(v.string()),
});

export type GenerationSummary = {
  succeeded: number;
  failed: number;
  cacheHits: number;
  quotaBlocked: number;
  quotaError?: string;
};

export const generateDecoratedImages = internalAction({
  args: {
    roundId: v.id("rounds"),
    model: v.optional(acceptedImageModelValidator),
    shouldDeletePreviousDecorated: v.optional(v.boolean()),
  },
  returns: generationSummaryValidator,
  handler: async (
    ctx,
    { roundId, model },
  ): Promise<GenerationSummary> => {
    const handledPromptIds = new Set<Id<"prompts">>();
    let succeeded = 0;
    let failed = 0;
    let cacheHits = 0;
    let quotaBlocked = 0;
    let quotaError: string | undefined;

    try {
      const round = await ctx.runQuery(internal.game.getRoundData, { roundId });
      if (!round) {
        console.log(`[generateDecoratedImages] Round ${roundId} not found`);
        return { succeeded, failed, cacheHits, quotaBlocked };
      }

      const prompts = await ctx.runQuery(internal.game.getPromptsForRound, {
        roundId,
      });
      if (prompts.length === 0) {
        console.log(
          `[generateDecoratedImages] No prompts found for round ${roundId}`,
        );
        return { succeeded, failed, cacheHits, quotaBlocked };
      }

      const providerEnv = readProviderEnv();
      const configuredOrder = parseProviderOrder(
        providerEnv.IMAGE_PROVIDER_ORDER,
      );
      const preferredModel = normalizeImageModel(model);
      const cacheCandidateOrder = buildCacheCandidateOrder(
        preferredModel,
        configuredOrder,
      );
      const providerChain = resolveAvailableProviderChain({
        preferredModel,
        env: providerEnv,
      });
      const primaryModel =
        preferredModel ?? configuredOrder[0] ?? DEFAULT_IMAGE_MODEL;

      const cacheEnabled = process.env.ENABLE_IMAGE_CACHE !== "false";
      const quotaConfig = getQuotaLimitsConfig();
      const now = Date.now();
      const dayKey = getUtcDayKey(now);

      console.log(
        `[generateDecoratedImages] Round ${roundId}: ${prompts.length} prompts, chain=[${providerChain.join(", ")}], cache=${cacheEnabled}`,
      );

      const promptsToProcess: Array<{ id: Id<"prompts">; text: string }> = [];
      for (const rawPrompt of prompts as Array<{ _id: Id<"prompts">; text: string }>) {
        const sanitized = sanitizePrompt(rawPrompt.text);
        try {
          assertModeratedPromptPair(round.questionText, sanitized, {
            workSafeStrict: round.workSafeStrict,
          });
        } catch (moderationError) {
          const message =
            moderationError instanceof ConvexError &&
            typeof moderationError.data === "string"
              ? moderationError.data
              : moderationError instanceof Error
                ? moderationError.message
                : "Prompt blocked by moderation";
          await ctx.runMutation(internal.game.storeImageError, {
            promptId: rawPrompt._id,
            error: message,
          });
          handledPromptIds.add(rawPrompt._id);
          failed++;
          continue;
        }
        promptsToProcess.push({
          id: rawPrompt._id,
          text: sanitized,
        });
      }

      const cacheMissPrompts: Array<{ id: Id<"prompts">; text: string }> = [];

      for (const prompt of promptsToProcess) {
        if (cacheEnabled) {
          const candidateHashes = await Promise.all(
            cacheCandidateOrder.map((candidateModel) =>
              computeImageCacheKey(
                round.questionText,
                prompt.text,
                candidateModel,
              ),
            ),
          );

          const cached = await ctx.runMutation(
            internal.game.lookupAndTouchImageCache,
            { promptHashes: candidateHashes, now },
          );

          if (cached.hit) {
            const cachedCanonical =
              normalizeImageModel(cached.model) ?? primaryModel;
            const cachedProvider = getProviderName(cachedCanonical);

            await ctx.runMutation(internal.game.storeGeneratedImage, {
              promptId: prompt.id,
              imageUrl: cached.imageUrl,
              storageId: cached.storageId,
              metadata: {
                model: cachedCanonical,
                provider: cachedProvider,
                cacheHit: true,
                estimatedCost: 0,
                costCurrency: "USD",
                timestamp: Date.now(),
                generatedAt: Date.now(),
              },
            });

            await ctx.runMutation(internal.game.recordGenerationLedger, {
              dayKey,
              hostUserId: round.hostUserId,
              roomId: round.roomId,
              roundId,
              provider: cachedProvider,
              model: cachedCanonical,
              estimatedCostUsd: 0,
              cacheHit: true,
              status: "succeeded",
              consumeCredit: false,
            });

            handledPromptIds.add(prompt.id);
            cacheHits++;
            succeeded++;
            continue;
          }
        }

        cacheMissPrompts.push(prompt);
      }

      const allowedToGenerate: Array<{
        prompt: { id: Id<"prompts">; text: string };
        ledgerId: Id<"generationLedger">;
        usesCredit: boolean;
      }> = [];

      if (cacheMissPrompts.length > 0) {
        const promptById = new Map(
          cacheMissPrompts.map((p) => [p.id, p] as const),
        );

        const reservations = await ctx.runMutation(
          internal.game.reserveGenerationSlots,
          {
            dayKey,
            hostUserId: round.hostUserId,
            roomId: round.roomId,
            roundId,
            provider: getProviderName(primaryModel),
            model: primaryModel,
            promptIds: cacheMissPrompts.map((p) => p.id),
            ...quotaConfig,
            now,
          },
        );

        for (const reservation of reservations) {
          const prompt = promptById.get(reservation.promptId);
          if (!prompt) continue;

          if (!reservation.allowed) {
            const msg = reservation.error ?? "Daily image generation limit reached.";
            quotaBlocked++;
            failed++;
            quotaError = quotaError ?? msg;

            await ctx.runMutation(internal.game.storeImageError, {
              promptId: prompt.id,
              error: msg,
            });
            handledPromptIds.add(prompt.id);
            continue;
          }

          allowedToGenerate.push({
            prompt,
            ledgerId: reservation.ledgerId,
            usesCredit: reservation.usesCredit,
          });
        }
      }

      for (
        let i = 0;
        i < allowedToGenerate.length;
        i += MAX_CONCURRENT_GENERATIONS
      ) {
        const batch = allowedToGenerate.slice(
          i,
          i + MAX_CONCURRENT_GENERATIONS,
        );

        await Promise.allSettled(
          batch.map(async ({ prompt, ledgerId, usesCredit }) => {
            let storedImage = false;
            try {
              const result = await executeWithProviderFallback(
                providerChain,
                (candidateModel) =>
                  dispatchProvider(
                    ctx,
                    candidateModel,
                    prompt.text,
                    round.questionText,
                  ),
              );

              if (result.ok) {
                await ctx.runMutation(internal.game.storeGeneratedImage, {
                  promptId: prompt.id,
                  imageUrl: result.url,
                  storageId: result.storageId,
                  metadata: {
                    ...result.metadata,
                    cacheHit: false,
                    generatedAt: Date.now(),
                  },
                });
                storedImage = true;
                handledPromptIds.add(prompt.id);

                await ctx.runMutation(
                  internal.game.finalizeGenerationReservation,
                  {
                    ledgerId,
                    status: "succeeded",
                    provider: result.provider,
                    model: result.model,
                    estimatedCostUsd: result.estimatedCostUsd,
                    refundCredit: false,
                  },
                );

                if (cacheEnabled) {
                  try {
                    const promptHash = await computeImageCacheKey(
                      round.questionText,
                      prompt.text,
                      result.model,
                    );
                    await ctx.runMutation(internal.game.storeImageCache, {
                      promptHash,
                      imageUrl: result.url,
                      storageId: result.storageId,
                      model: result.model,
                      originalPrompt: prompt.text,
                      questionText: round.questionText,
                    });
                  } catch (cacheError) {
                    console.warn(
                      `[generateDecoratedImages] Failed to populate imageCache for prompt ${prompt.id}:`,
                      cacheError,
                    );
                  }
                }

                succeeded++;
                return;
              }

              console.error(
                `[generateDecoratedImages] All providers failed for prompt ${prompt.id}: ${result.error}`,
              );

              await ctx.runMutation(
                internal.game.finalizeGenerationReservation,
                {
                  ledgerId,
                  status: "failed",
                  provider: getProviderName(primaryModel),
                  model: primaryModel,
                  estimatedCostUsd: 0,
                  refundCredit: usesCredit,
                },
              );

              await ctx.runMutation(internal.game.storeImageError, {
                promptId: prompt.id,
                error: result.error,
              });
              handledPromptIds.add(prompt.id);
              failed++;
            } catch (promptError) {
              const errMsg =
                promptError instanceof Error
                  ? promptError.message
                  : "Unexpected generation error";
              console.error(
                `[generateDecoratedImages] Prompt ${prompt.id} failed unexpectedly:`,
                promptError,
              );

              try {
                await ctx.runMutation(
                  internal.game.finalizeGenerationReservation,
                  {
                    ledgerId,
                    status: storedImage ? "succeeded" : "failed",
                    provider: getProviderName(primaryModel),
                    model: primaryModel,
                    estimatedCostUsd: 0,
                    refundCredit: !storedImage && usesCredit,
                  },
                );
              } catch (finalizeError) {
                console.error(
                  `[generateDecoratedImages] Failed to finalize reservation ${ledgerId}:`,
                  finalizeError,
                );
              }

              if (!storedImage && !handledPromptIds.has(prompt.id)) {
                try {
                  await ctx.runMutation(internal.game.storeImageError, {
                    promptId: prompt.id,
                    error: errMsg,
                  });
                  handledPromptIds.add(prompt.id);
                } catch (storeErr) {
                  console.error(
                    `[generateDecoratedImages] Failed to store error for prompt ${prompt.id}:`,
                    storeErr,
                  );
                }
              }

              if (storedImage) {
                succeeded++;
              } else {
                failed++;
              }
            }
          }),
        );
      }

      console.log(
        `[generateDecoratedImages] Round ${roundId} completed: succeeded=${succeeded}, cacheHits=${cacheHits}, failed=${failed}, quotaBlocked=${quotaBlocked}`,
      );

      return { succeeded, failed, cacheHits, quotaBlocked, quotaError };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown generation error";
      console.error(
        `[generateDecoratedImages] Fatal error processing round ${roundId}:`,
        error,
      );

      const prompts = await ctx.runQuery(internal.game.getPromptsForRound, {
        roundId,
      });
      for (const prompt of prompts) {
        if (handledPromptIds.has(prompt._id)) {
          continue;
        }
        try {
          await ctx.runMutation(internal.game.storeImageError, {
            promptId: prompt._id,
            error: errorMessage,
          });
          failed++;
        } catch (storeError) {
          console.error(
            `[generateDecoratedImages] Failed to store error for prompt ${prompt._id}:`,
            storeError,
          );
        }
      }

      return { succeeded, failed, cacheHits, quotaBlocked, quotaError };
    }
  },
});

/**
 * Test function for checking generation capabilities with provider fallback.
 */
export const testGeneration = internalAction({
  args: {
    prompt: v.string(),
    model: v.optional(acceptedImageModelValidator),
  },
  returns: v.object({
    success: v.boolean(),
    imageUrl: v.optional(v.string()),
    error: v.optional(v.string()),
    metadata: v.optional(
      v.object({
        model: v.string(),
        provider: v.string(),
        timestamp: v.number(),
        estimatedCostUsd: v.number(),
      }),
    ),
  }),
  handler: async (ctx, { prompt, model }) => {
    const sanitized = sanitizePrompt(prompt);
    const moderation = moderatePromptText(sanitized);
    if (moderation.allowed === false) {
      return {
        success: false,
        error: moderation.userMessage,
      };
    }

    const preferredModel = normalizeImageModel(model);
    const chain = resolveAvailableProviderChain({
      preferredModel,
      env: readProviderEnv(),
    });
    const questionText = "Create a test image for:";

    const result = await executeWithProviderFallback(chain, (candidateModel) =>
      dispatchProvider(ctx, candidateModel, sanitized, questionText),
    );

    if (!result.ok) {
      return {
        success: false,
        error: result.error,
      };
    }

    return {
      success: true,
      imageUrl: result.url,
      metadata: {
        model: result.model,
        provider: result.provider,
        timestamp: result.metadata.timestamp,
        estimatedCostUsd: result.estimatedCostUsd,
      },
    };
  },
});

/**
 * Get available generation models and their configuration status.
 */
export const getGenerationStatus = internalAction({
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
  handler: async () => {
    return getProviderModelsStatus(readProviderEnv());
  },
});
