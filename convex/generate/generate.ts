"use node";

import { internalAction, type ActionCtx } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { generateWithGoogle } from "./google";
import { generateWithFal } from "./fal";
import { generateWithOpenAI } from "./openai";
import { directComedyPrompt } from "./comedyDirector";
import { resizeAndConvertToWebp, sanitizePrompt } from "./lib";
import {
  acceptedImageModelValidator,
  computeImageCacheKey,
  DEFAULT_IMAGE_MODEL,
  executeWithProviderFallback,
  getProviderModelsStatus,
  getProviderName,
  IMAGE_GENERATION_FAILED_MESSAGE,
  NO_PROVIDERS_AVAILABLE_MESSAGE,
  normalizeImageModel,
  parseProviderOrder,
  resolveAvailableProviderChain,
  type CanonicalImageModel,
  type ProviderEnv,
  type ProviderGenerationOutput,
  SAFETY_BLOCK_MESSAGE,
} from "./providers";
import {
  comedyLensValidator,
  DEFAULT_COMEDY_LENS,
  type ComedyLens,
} from "../lib/comedyLens";
import { GAME_CONFIG } from "../lib/constants";
import { getQuotaLimitsConfig, getUtcDayKey } from "../lib/quota";
import {
  assertModeratedPromptPair,
  moderatePromptText,
} from "../lib/moderation";

export const MAX_CONCURRENT_GENERATIONS = 6;

const PHASE_END_BUFFER_MS = 2_000;
const MAX_GENERATION_WINDOW_MS =
  GAME_CONFIG.GENERATION_PHASE_DURATION - PHASE_END_BUFFER_MS;
const TEST_GENERATION_WINDOW_MS = 60_000;
const TEST_QUESTION_TEXT = "A candid photo of";

interface GenerationDeadline {
  readonly at: number;
  readonly signal: AbortSignal;
}

function createDeadline(at: number): GenerationDeadline {
  return { at, signal: AbortSignal.timeout(Math.max(0, at - Date.now())) };
}

function getRoundDeadline(phaseEndTime: number | undefined): GenerationDeadline {
  const latest = Date.now() + MAX_GENERATION_WINDOW_MS;
  return createDeadline(
    phaseEndTime === undefined
      ? latest
      : Math.min(latest, phaseEndTime - PHASE_END_BUFFER_MS),
  );
}

function readProviderEnv(): ProviderEnv {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_GENAI_API_KEY: process.env.GOOGLE_GENAI_API_KEY,
    GOOGLE_AI_API_KEY: process.env.GOOGLE_AI_API_KEY,
    FAL_KEY: process.env.FAL_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    IMAGE_PROVIDER_ORDER: process.env.IMAGE_PROVIDER_ORDER,
    MAX_IMAGE_COST_USD: process.env.MAX_IMAGE_COST_USD,
  };
}

interface PromptToGenerate {
  id: Id<"prompts">;
  text: string;
  lens: ComedyLens;
}

async function dispatchProvider(
  model: CanonicalImageModel,
  prompt: string,
  questionText: string,
  directedPrompt: string,
  { at, signal }: GenerationDeadline,
): Promise<ProviderGenerationOutput> {
  switch (model) {
    case "google/gemini-2.5-flash-image":
      return await generateWithGoogle(prompt, questionText, {
        signal,
        directedPrompt,
      });
    case "fal/flux-schnell":
      return await generateWithFal(prompt, questionText, {
        signal,
        directedPrompt,
      });
    case "openai/gpt-image-2.5-flare":
      return await generateWithOpenAI(prompt, questionText, {
        signal,
        timeoutMs: Math.max(1, at - Date.now()),
        directedPrompt,
      });
  }
}

async function uploadProviderImage(
  ctx: ActionCtx,
  imageBytes: Uint8Array,
): Promise<{ url: string; storageId: Id<"_storage"> }> {
  const webp = await resizeAndConvertToWebp(Buffer.from(imageBytes));
  const storageId = await ctx.storage.store(
    new Blob([new Uint8Array(webp)], { type: "image/webp" }),
  );
  const url = await ctx.storage.getUrl(storageId);
  if (!url) {
    throw new Error("Failed to get storage URL after image upload");
  }
  return { url, storageId };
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
  configurationError: v.optional(v.string()),
});

export type GenerationSummary = {
  succeeded: number;
  failed: number;
  cacheHits: number;
  quotaBlocked: number;
  quotaError?: string;
  configurationError?: string;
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
    let configurationError: string | undefined;

    try {
      const round = await ctx.runQuery(internal.game.getRoundData, { roundId });
      if (!round) {
        console.log(`[generateDecoratedImages] Round ${roundId} not found`);
        return { succeeded, failed, cacheHits, quotaBlocked };
      }

      if (round.status !== "generating") {
        console.log(
          `[generateDecoratedImages] Round ${roundId} is already ${round.status}`,
        );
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
      const [primaryModel] = providerChain;
      const deadline = getRoundDeadline(round.phaseEndTime);
      const cooldown = new Set<CanonicalImageModel>();

      const cacheEnabled = process.env.ENABLE_IMAGE_CACHE !== "false";
      const quotaConfig = getQuotaLimitsConfig();
      const now = Date.now();
      const dayKey = getUtcDayKey(now);

      console.log(
        `[generateDecoratedImages] Round ${roundId}: ${prompts.length} prompts, chain=[${providerChain.join(", ")}], cache=${cacheEnabled}`,
      );

      const promptsToProcess: PromptToGenerate[] = [];
      for (const rawPrompt of prompts) {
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
          lens: rawPrompt.lens ?? DEFAULT_COMEDY_LENS,
        });
      }

      const cacheMissPrompts: PromptToGenerate[] = [];

      for (const prompt of promptsToProcess) {
        if (cacheEnabled) {
          const candidateHashes = await Promise.all(
            cacheCandidateOrder.map((candidateModel) =>
              computeImageCacheKey(
                round.questionText,
                prompt.text,
                candidateModel,
                { lens: prompt.lens, workSafeStrict: round.workSafeStrict },
              ),
            ),
          );

          const cached = await ctx.runMutation(
            internal.game.lookupAndTouchImageCache,
            { promptHashes: candidateHashes, now },
          );

          if (cached.hit) {
            const cachedCanonical =
              normalizeImageModel(cached.model) ?? DEFAULT_IMAGE_MODEL;
            const cachedProvider = getProviderName(cachedCanonical);

            const stored = await ctx.runMutation(internal.game.storeGeneratedImage, {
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
            handledPromptIds.add(prompt.id);
            if (!stored) {
              failed++;
              continue;
            }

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

            cacheHits++;
            succeeded++;
            continue;
          }
        }

        cacheMissPrompts.push(prompt);
      }

      const allowedToGenerate: Array<{
        prompt: PromptToGenerate;
        ledgerId: Id<"generationLedger">;
        usesCredit: boolean;
      }> = [];

      if (cacheMissPrompts.length > 0 && !primaryModel) {
        configurationError = NO_PROVIDERS_AVAILABLE_MESSAGE;
        console.error(`[generateDecoratedImages] ${configurationError}`);
        for (const prompt of cacheMissPrompts) {
          await ctx.runMutation(internal.game.storeImageError, {
            promptId: prompt.id,
            error: configurationError,
          });
          handledPromptIds.add(prompt.id);
          failed++;
        }
      } else if (cacheMissPrompts.length > 0) {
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
            let billedModel = primaryModel;
            let billedCostUsd = 0;

            const settleReservation = async (
              status: "succeeded" | "failed",
            ) => {
              try {
                await ctx.runMutation(
                  internal.game.finalizeGenerationReservation,
                  {
                    ledgerId,
                    status,
                    provider: getProviderName(billedModel),
                    model: billedModel,
                    estimatedCostUsd: billedCostUsd,
                    refundCredit: status === "failed" && usesCredit,
                  },
                );
              } catch (finalizeError) {
                console.error(
                  `[generateDecoratedImages] Failed to finalize reservation ${ledgerId}:`,
                  finalizeError,
                );
              }
            };

            const failPrompt = async (playerMessage: string) => {
              failed++;
              await settleReservation("failed");
              try {
                await ctx.runMutation(internal.game.storeImageError, {
                  promptId: prompt.id,
                  error: playerMessage,
                });
                handledPromptIds.add(prompt.id);
              } catch (storeError) {
                console.error(
                  `[generateDecoratedImages] Failed to store error for prompt ${prompt.id}:`,
                  storeError,
                );
              }
            };

            try {
              const { prompt: directedPrompt } = await directComedyPrompt({
                questionText: round.questionText,
                userPrompt: prompt.text,
                lens: prompt.lens,
                workSafeStrict: round.workSafeStrict,
                signal: deadline.signal,
              });

              const result = await executeWithProviderFallback(
                providerChain,
                (candidateModel) =>
                  dispatchProvider(
                    candidateModel,
                    prompt.text,
                    round.questionText,
                    directedPrompt,
                    deadline,
                  ),
                { signal: deadline.signal, cooldown },
              );

              if (result.ok === false) {
                console.error(
                  `[generateDecoratedImages] All providers failed for prompt ${prompt.id}: ${result.error}`,
                );
                billedModel = result.attempts.at(-1)?.model ?? primaryModel;
                await failPrompt(
                  result.safetyBlocked
                    ? SAFETY_BLOCK_MESSAGE
                    : IMAGE_GENERATION_FAILED_MESSAGE,
                );
                return;
              }

              billedModel = result.model;
              billedCostUsd = result.estimatedCostUsd;

              const { url, storageId } = await uploadProviderImage(
                ctx,
                result.imageBytes,
              );
              storedImage = await ctx.runMutation(
                internal.game.storeGeneratedImage,
                {
                  promptId: prompt.id,
                  imageUrl: url,
                  storageId,
                  metadata: {
                    ...result.metadata,
                    cacheHit: false,
                    generatedAt: Date.now(),
                  },
                },
              );
              if (!storedImage) {
                console.warn(
                  `[generateDecoratedImages] Discarded late image for prompt ${prompt.id}`,
                );
                await failPrompt(IMAGE_GENERATION_FAILED_MESSAGE);
                return;
              }

              succeeded++;
              handledPromptIds.add(prompt.id);
              await settleReservation("succeeded");

              if (cacheEnabled) {
                const promptHash = await computeImageCacheKey(
                  round.questionText,
                  prompt.text,
                  result.model,
                  { lens: prompt.lens, workSafeStrict: round.workSafeStrict },
                );
                await ctx.runMutation(internal.game.storeImageCache, {
                  promptHash,
                  imageUrl: url,
                  storageId,
                  model: result.model,
                  originalPrompt: prompt.text,
                  questionText: round.questionText,
                });
              }
            } catch (promptError) {
              console.error(
                `[generateDecoratedImages] Prompt ${prompt.id} failed unexpectedly:`,
                promptError,
              );
              if (!storedImage) {
                await failPrompt(IMAGE_GENERATION_FAILED_MESSAGE);
              }
            }
          }),
        );
      }

      console.log(
        `[generateDecoratedImages] Round ${roundId} completed: succeeded=${succeeded}, cacheHits=${cacheHits}, failed=${failed}, quotaBlocked=${quotaBlocked}`,
      );

      return {
        succeeded,
        failed,
        cacheHits,
        quotaBlocked,
        quotaError,
        configurationError,
      };
    } catch (error) {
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
            error: IMAGE_GENERATION_FAILED_MESSAGE,
          });
          failed++;
        } catch (storeError) {
          console.error(
            `[generateDecoratedImages] Failed to store error for prompt ${prompt._id}:`,
            storeError,
          );
        }
      }

      return {
        succeeded,
        failed,
        cacheHits,
        quotaBlocked,
        quotaError,
        configurationError,
      };
    }
  },
});

export const testGeneration = internalAction({
  args: {
    prompt: v.string(),
    model: v.optional(acceptedImageModelValidator),
    lens: v.optional(comedyLensValidator),
    questionText: v.optional(v.string()),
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
  handler: async (
    ctx,
    {
      prompt,
      model,
      lens = DEFAULT_COMEDY_LENS,
      questionText = TEST_QUESTION_TEXT,
    },
  ) => {
    const sanitized = sanitizePrompt(prompt);
    const moderation = moderatePromptText(`${questionText} ${sanitized}`);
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

    const deadline = createDeadline(Date.now() + TEST_GENERATION_WINDOW_MS);
    const { prompt: directedPrompt } = await directComedyPrompt({
      questionText,
      userPrompt: sanitized,
      lens,
      workSafeStrict: false,
      signal: deadline.signal,
    });
    const result = await executeWithProviderFallback(
      chain,
      (candidateModel) =>
        dispatchProvider(
          candidateModel,
          sanitized,
          questionText,
          directedPrompt,
          deadline,
        ),
      { signal: deadline.signal },
    );

    if (result.ok === false) {
      return {
        success: false,
        error: result.error,
      };
    }

    const { url } = await uploadProviderImage(ctx, result.imageBytes);

    return {
      success: true,
      imageUrl: url,
      metadata: {
        model: result.model,
        provider: result.provider,
        timestamp: result.metadata.timestamp,
        estimatedCostUsd: result.estimatedCostUsd,
      },
    };
  },
});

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
