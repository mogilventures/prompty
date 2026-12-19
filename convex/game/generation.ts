/**
 * Game Generation Module
 * Handles AI image generation tracking and progress.
 */
import { internalMutation, internalQuery } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { IMAGE_CACHE_TTL_MS } from "../generate/providers";
import { evaluateGenerationQuota } from "../lib/quota";
import { gameLog } from "../lib/logger";

const log = gameLog.generation;

/**
 * Store a successfully generated image
 */
export const storeGeneratedImage = internalMutation({
  args: {
    promptId: v.id("prompts"),
    imageUrl: v.string(),
    storageId: v.id("_storage"),
    generatedAt: v.optional(v.number()),
    metadata: v.optional(
      v.object({
        model: v.string(),
        provider: v.optional(v.string()),
        cacheHit: v.optional(v.boolean()),
        timestamp: v.optional(v.number()),
        generatedAt: v.optional(v.number()),
        promptTokenCount: v.optional(v.number()),
        candidatesTokenCount: v.optional(v.number()),
        totalTokenCount: v.optional(v.number()),
        seed: v.optional(v.number()),
        revisedPrompt: v.optional(v.string()),
        useImageEdit: v.optional(v.boolean()),
        inference_steps: v.optional(v.number()),
        estimatedCost: v.optional(v.number()),
        costCurrency: v.optional(v.string()),
      })
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Store the generated image
    await ctx.db.insert("generatedImages", {
      promptId: args.promptId,
      imageUrl: args.imageUrl,
      storageId: args.storageId,
      metadata: args.metadata,
      generatedAt: args.generatedAt || Date.now(),
    });

    // Get the prompt to find the round and increment progress
    const prompt = await ctx.db.get(args.promptId);
    if (prompt) {
      await ctx.runMutation(internal.game.incrementGenerationProgress, {
        roundId: prompt.roundId,
      });
    }

    log.info("image_stored", { promptId: args.promptId });
    return null;
  },
});

/**
 * Store an image generation error with fallback
 */
export const storeImageError = internalMutation({
  args: {
    promptId: v.id("prompts"),
    error: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Use a fallback image with error message
    await ctx.db.insert("generatedImages", {
      promptId: args.promptId,
      imageUrl: `/placeholder.svg?text=${encodeURIComponent("Error: " + args.error.substring(0, 20))}`,
      error: args.error,
      generatedAt: Date.now(),
    });

    // Get the prompt to find the round and increment progress
    const prompt = await ctx.db.get(args.promptId);
    if (prompt) {
      await ctx.runMutation(internal.game.incrementGenerationProgress, {
        roundId: prompt.roundId,
      });
    }

    log.error("image_error_stored", args.error, { promptId: args.promptId });
    return null;
  },
});

/**
 * Mark generation as complete for a round
 */
export const markGenerationComplete = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.roundId, {
      generationCompletedAt: Date.now(),
    });

    // Check for early transition opportunity
    await ctx.runMutation(internal.game.checkAllImagesGenerated, {
      roundId: args.roundId,
    });

    log.info("generation_marked_complete", { roundId: args.roundId });
    return null;
  },
});

/**
 * Mark generation as failed for a round
 */
export const markGenerationFailed = internalMutation({
  args: {
    roundId: v.id("rounds"),
    error: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.roundId, {
      generationError: args.error,
      generationCompletedAt: Date.now(),
    });
    log.error("generation_failed", args.error, { roundId: args.roundId });
    return null;
  },
});

/**
 * Progress tracking for early generation phase completion
 */
export const incrementGenerationProgress = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round || round.status !== "generating") {
      log.debug("not_in_generating_phase", { roundId: args.roundId });
      return null;
    }

    const newCount = (round.generationCompletedCount || 0) + 1;
    await ctx.db.patch(args.roundId, {
      generationCompletedCount: newCount,
    });

    log.info("progress_incremented", {
      roundId: args.roundId,
      completed: newCount,
      expected: round.generationExpectedCount || 0,
    });

    // Check if all images are complete
    await ctx.runMutation(internal.game.checkAllImagesGenerated, {
      roundId: args.roundId,
    });

    return null;
  },
});

/**
 * Check if all images have been generated and trigger early transition
 */
export const checkAllImagesGenerated = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round || round.status !== "generating") {
      log.debug("not_in_generating_phase", { roundId: args.roundId });
      return null;
    }

    const expected = round.generationExpectedCount || 0;
    const completed = round.generationCompletedCount || 0;

    log.debug("checking_generation_status", {
      roundId: args.roundId,
      completed,
      expected,
    });

    // Check if all images are done (including errors)
    if (expected > 0 && completed >= expected) {
      log.info("all_images_generated", { roundId: args.roundId });

      // Cancel scheduled transition if it exists
      if (round.scheduledTransitionId) {
        try {
          await ctx.scheduler.cancel(round.scheduledTransitionId);
          log.debug("cancelled_scheduled_transition", { roundId: args.roundId });
        } catch (error) {
          log.warn("could_not_cancel_transition", { roundId: args.roundId, error });
        }

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: undefined,
          generationCompletedAt: Date.now(),
        });
      }

      // Trigger immediate transition to voting with a small delay
      await ctx.scheduler.runAfter(500, internal.game.transitionPhase, {
        roundId: args.roundId,
      });
      log.info("early_transition_scheduled", { roundId: args.roundId });
    }

    return null;
  },
});

/**
 * Verify prompts exist and trigger AI generation with retry mechanism
 */
export const verifyAndTriggerGeneration = internalMutation({
  args: {
    roundId: v.id("rounds"),
    retryCount: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const retryCount = args.retryCount || 0;
    const maxRetries = 3;

    log.info("verify_generation", {
      roundId: args.roundId,
      attempt: retryCount + 1,
      maxRetries,
    });

    // Check if prompts exist using the same query as AI generation
    const prompts = await ctx.runQuery(internal.game.getPromptsForRound, {
      roundId: args.roundId,
    });

    if (prompts.length > 0) {
      // Prompts found! Trigger AI generation
      log.info("prompts_found_triggering_ai", {
        roundId: args.roundId,
        promptCount: prompts.length,
      });
      await ctx.scheduler.runAfter(0, internal.ai.generateAIImages, {
        roundId: args.roundId,
      });
    } else if (retryCount < maxRetries) {
      // No prompts found, retry after delay
      const delayMs = (retryCount + 1) * 1000;
      log.warn("no_prompts_retrying", {
        roundId: args.roundId,
        attempt: retryCount + 1,
        delayMs,
      });

      await ctx.scheduler.runAfter(delayMs, internal.game.verifyAndTriggerGeneration, {
        roundId: args.roundId,
        retryCount: retryCount + 1,
      });
    } else {
      // Max retries reached, mark generation as failed
      log.error("max_retries_reached", "No prompts found after max retries", {
        roundId: args.roundId,
        maxRetries,
      });

      // Mark the round as having a generation error
      await ctx.db.patch(args.roundId, {
        generationError: `No prompts found after ${maxRetries} retry attempts`,
        generationCompletedAt: Date.now(),
        generationExpectedCount: 0,
        generationCompletedCount: 0,
      });

      // Transition to voting phase anyway
      await ctx.scheduler.runAfter(2000, internal.game.transitionPhase, {
        roundId: args.roundId,
      });
    }

    return null;
  },
});

/**
 * Get round data including question card and host ownership for quota enforcement
 */
export const getRoundData = internalQuery({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("rounds"),
      roomId: v.id("rooms"),
      hostUserId: v.id("users"),
      questionCardId: v.id("questionCards"),
      questionText: v.string(),
    })
  ),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round) return null;

    const room = await ctx.db.get(round.roomId);
    if (!room) return null;

    const questionCard = await ctx.db.get(round.questionCardId);
    if (!questionCard) return null;

    return {
      _id: round._id,
      roomId: round.roomId,
      hostUserId: room.hostId,
      questionCardId: round.questionCardId,
      questionText: questionCard.text,
    };
  },
});

/**
 * Look up the first non-expired imageCache hit for candidate prompt hashes and bump usage stats.
 */
export const lookupAndTouchImageCache = internalMutation({
  args: {
    promptHashes: v.array(v.string()),
    now: v.optional(v.number()),
  },
  returns: v.union(
    v.object({
      hit: v.literal(true),
      imageUrl: v.string(),
      storageId: v.id("_storage"),
      model: v.string(),
      promptHash: v.string(),
    }),
    v.object({
      hit: v.literal(false),
    })
  ),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();

    for (const promptHash of args.promptHashes) {
      const entries = await ctx.db
        .query("imageCache")
        .withIndex("by_hash", (q) => q.eq("promptHash", promptHash))
        .collect();

      for (const entry of entries) {
        if (entry.expiresAt <= now) {
          continue;
        }

        const freshUrl = await ctx.storage.getUrl(entry.storageId);
        if (!freshUrl) {
          continue;
        }

        await ctx.db.patch(entry._id, {
          imageUrl: freshUrl,
          lastUsedAt: now,
          metadata: entry.metadata
            ? {
                ...entry.metadata,
                generationCount: entry.metadata.generationCount + 1,
              }
            : undefined,
        });

        log.info("image_cache_hit", {
          promptHash,
          model: entry.model,
        });

        return {
          hit: true as const,
          imageUrl: freshUrl,
          storageId: entry.storageId,
          model: entry.model,
          promptHash,
        };
      }
    }

    return { hit: false as const };
  },
});

/**
 * Store or refresh a generated image entry in imageCache with a 7-day default TTL.
 */
export const storeImageCache = internalMutation({
  args: {
    promptHash: v.string(),
    imageUrl: v.string(),
    storageId: v.id("_storage"),
    model: v.string(),
    originalPrompt: v.string(),
    questionText: v.string(),
    ttlMs: v.optional(v.number()),
    now: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const expiresAt = now + (args.ttlMs ?? IMAGE_CACHE_TTL_MS);

    const existing = await ctx.db
      .query("imageCache")
      .withIndex("by_hash", (q) => q.eq("promptHash", args.promptHash))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        imageUrl: args.imageUrl,
        storageId: args.storageId,
        model: args.model,
        expiresAt,
        lastUsedAt: now,
        metadata: {
          originalPrompt: args.originalPrompt,
          questionText: args.questionText,
          generationCount: (existing.metadata?.generationCount ?? 0) + 1,
        },
      });
    } else {
      await ctx.db.insert("imageCache", {
        promptHash: args.promptHash,
        imageUrl: args.imageUrl,
        storageId: args.storageId,
        model: args.model,
        metadata: {
          originalPrompt: args.originalPrompt,
          questionText: args.questionText,
          generationCount: 1,
        },
        createdAt: now,
        expiresAt,
        lastUsedAt: now,
      });
    }

    return null;
  },
});

/**
 * Query daily non-cached succeeded generation counts (global + host) and host entitlement.
 */
export const getQuotaUsageAndEntitlement = internalQuery({
  args: {
    hostUserId: v.id("users"),
    dayKey: v.string(),
  },
  returns: v.object({
    globalUsedToday: v.number(),
    hostUsedToday: v.number(),
    entitlement: v.union(
      v.null(),
      v.object({
        plan: v.union(
          v.literal("free"),
          v.literal("host_pass"),
          v.literal("credits")
        ),
        dailyImageLimit: v.number(),
        creditBalance: v.number(),
        expiresAt: v.optional(v.number()),
      })
    ),
  }),
  handler: async (ctx, args) => {
    const dayEntries = await ctx.db
      .query("generationLedger")
      .withIndex("by_day", (q) => q.eq("dayKey", args.dayKey))
      .collect();

    let globalUsedToday = 0;
    for (const entry of dayEntries) {
      if (
        (entry.status === "succeeded" || entry.status === "reserved") &&
        !entry.cacheHit
      ) {
        globalUsedToday++;
      }
    }

    const hostEntries = await ctx.db
      .query("generationLedger")
      .withIndex("by_host_and_day", (q) =>
        q.eq("hostUserId", args.hostUserId).eq("dayKey", args.dayKey)
      )
      .collect();

    let hostUsedToday = 0;
    for (const entry of hostEntries) {
      if (
        (entry.status === "succeeded" || entry.status === "reserved") &&
        !entry.cacheHit
      ) {
        hostUsedToday++;
      }
    }

    const entitlementDoc = await ctx.db
      .query("hostEntitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.hostUserId))
      .unique();

    const entitlement = entitlementDoc
      ? {
          plan: entitlementDoc.plan,
          dailyImageLimit: entitlementDoc.dailyImageLimit,
          creditBalance: entitlementDoc.creditBalance,
          expiresAt: entitlementDoc.expiresAt,
        }
      : null;

    return {
      globalUsedToday,
      hostUsedToday,
      entitlement,
    };
  },
});

/**
 * Record a generation event in generationLedger and optionally deduct 1 prepaid credit.
 */
export const recordGenerationLedger = internalMutation({
  args: {
    dayKey: v.string(),
    hostUserId: v.id("users"),
    roomId: v.id("rooms"),
    roundId: v.id("rounds"),
    provider: v.string(),
    model: v.string(),
    estimatedCostUsd: v.number(),
    cacheHit: v.boolean(),
    status: v.union(
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("quota_blocked")
    ),
    consumeCredit: v.optional(v.boolean()),
    createdAt: v.optional(v.number()),
  },
  returns: v.id("generationLedger"),
  handler: async (ctx, args) => {
    const now = args.createdAt ?? Date.now();
    const ledgerId = await ctx.db.insert("generationLedger", {
      dayKey: args.dayKey,
      hostUserId: args.hostUserId,
      roomId: args.roomId,
      roundId: args.roundId,
      provider: args.provider,
      model: args.model,
      estimatedCostUsd: args.estimatedCostUsd,
      cacheHit: args.cacheHit,
      status: args.status,
      createdAt: now,
    });

    if (args.consumeCredit && args.status === "succeeded" && !args.cacheHit) {
      const entitlement = await ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", args.hostUserId))
        .unique();

      if (entitlement && entitlement.creditBalance > 0) {
        await ctx.db.patch(entitlement._id, {
          creditBalance: entitlement.creditBalance - 1,
          updatedAt: now,
        });
      }
    }

    return ledgerId;
  },
});

/**
 * Atomically check quota limits, reserve ledger slots, and deduct prepaid credits
 * in a single Convex transaction so concurrent rounds cannot overshoot caps or
 * double-spend credits.
 */
export const reserveGenerationSlots = internalMutation({
  args: {
    dayKey: v.string(),
    hostUserId: v.id("users"),
    roomId: v.id("rooms"),
    roundId: v.id("rounds"),
    provider: v.string(),
    model: v.string(),
    promptIds: v.array(v.id("prompts")),
    dailyGlobalImageLimit: v.number(),
    dailyHostImageLimit: v.number(),
    now: v.optional(v.number()),
  },
  returns: v.array(
    v.object({
      promptId: v.id("prompts"),
      allowed: v.boolean(),
      ledgerId: v.id("generationLedger"),
      usesCredit: v.boolean(),
      error: v.optional(v.string()),
    })
  ),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();

    const dayEntries = await ctx.db
      .query("generationLedger")
      .withIndex("by_day", (q) => q.eq("dayKey", args.dayKey))
      .collect();

    let runningGlobalUsed = 0;
    for (const entry of dayEntries) {
      if (
        (entry.status === "succeeded" || entry.status === "reserved") &&
        !entry.cacheHit
      ) {
        runningGlobalUsed++;
      }
    }

    const hostEntries = await ctx.db
      .query("generationLedger")
      .withIndex("by_host_and_day", (q) =>
        q.eq("hostUserId", args.hostUserId).eq("dayKey", args.dayKey)
      )
      .collect();

    let runningHostUsed = 0;
    for (const entry of hostEntries) {
      if (
        (entry.status === "succeeded" || entry.status === "reserved") &&
        !entry.cacheHit
      ) {
        runningHostUsed++;
      }
    }

    const entitlementDoc = await ctx.db
      .query("hostEntitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.hostUserId))
      .unique();

    const runningEntitlement = entitlementDoc
      ? {
          plan: entitlementDoc.plan,
          dailyImageLimit: entitlementDoc.dailyImageLimit,
          creditBalance: entitlementDoc.creditBalance,
          expiresAt: entitlementDoc.expiresAt,
        }
      : null;

    let creditsToDeduct = 0;
    const reservations: Array<{
      promptId: typeof args.promptIds[number];
      allowed: boolean;
      ledgerId: Awaited<ReturnType<typeof ctx.db.insert<"generationLedger">>>;
      usesCredit: boolean;
      error?: string;
    }> = [];

    for (const promptId of args.promptIds) {
      const decision = evaluateGenerationQuota({
        globalUsedToday: runningGlobalUsed,
        hostUsedToday: runningHostUsed,
        entitlement: runningEntitlement,
        config: {
          dailyGlobalImageLimit: args.dailyGlobalImageLimit,
          dailyHostImageLimit: args.dailyHostImageLimit,
        },
        now,
        cacheHit: false,
      });

      if (!decision.allowed) {
        const ledgerId = await ctx.db.insert("generationLedger", {
          dayKey: args.dayKey,
          hostUserId: args.hostUserId,
          roomId: args.roomId,
          roundId: args.roundId,
          provider: "quota",
          model: args.model,
          estimatedCostUsd: 0,
          cacheHit: false,
          status: "quota_blocked",
          createdAt: now,
        });
        reservations.push({
          promptId,
          allowed: false,
          ledgerId,
          usesCredit: false,
          error: decision.message,
        });
        continue;
      }

      const ledgerId = await ctx.db.insert("generationLedger", {
        dayKey: args.dayKey,
        hostUserId: args.hostUserId,
        roomId: args.roomId,
        roundId: args.roundId,
        provider: args.provider,
        model: args.model,
        estimatedCostUsd: 0,
        cacheHit: false,
        status: "reserved",
        createdAt: now,
      });

      runningGlobalUsed++;
      runningHostUsed++;
      if (decision.usesCredit && runningEntitlement) {
        runningEntitlement.creditBalance = Math.max(
          0,
          runningEntitlement.creditBalance - 1
        );
        creditsToDeduct++;
      }

      reservations.push({
        promptId,
        allowed: true,
        ledgerId,
        usesCredit: decision.usesCredit,
      });
    }

    if (creditsToDeduct > 0 && entitlementDoc) {
      await ctx.db.patch(entitlementDoc._id, {
        creditBalance: Math.max(0, entitlementDoc.creditBalance - creditsToDeduct),
        updatedAt: now,
      });
    }

    return reservations;
  },
});

/**
 * Finalize a previously reserved generation slot as succeeded or failed.
 * Refunds the reserved credit if generation failed.
 */
export const finalizeGenerationReservation = internalMutation({
  args: {
    ledgerId: v.id("generationLedger"),
    status: v.union(v.literal("succeeded"), v.literal("failed")),
    provider: v.string(),
    model: v.string(),
    estimatedCostUsd: v.number(),
    refundCredit: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const entry = await ctx.db.get(args.ledgerId);
    if (!entry || entry.status !== "reserved") {
      return null;
    }

    await ctx.db.patch(args.ledgerId, {
      status: args.status,
      provider: args.provider,
      model: args.model,
      estimatedCostUsd: args.estimatedCostUsd,
    });

    if (args.status === "failed" && args.refundCredit) {
      const entitlement = await ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", entry.hostUserId))
        .unique();

      if (entitlement) {
        await ctx.db.patch(entitlement._id, {
          creditBalance: entitlement.creditBalance + 1,
          updatedAt: Date.now(),
        });
      }
    }

    return null;
  },
});

/**
 * Get all prompts for a round
 */
export const getPromptsForRound = internalQuery({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.array(
    v.object({
      _id: v.id("prompts"),
      _creationTime: v.number(),
      text: v.string(),
      playerId: v.id("players"),
      roundId: v.id("rounds"),
      submittedAt: v.number(),
    })
  ),
  handler: async (ctx, args) => {
    log.debug("retrieving_prompts", { roundId: args.roundId });

    const prompts = await ctx.db
      .query("prompts")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    log.debug("prompts_retrieved", {
      roundId: args.roundId,
      count: prompts.length,
    });

    return prompts;
  },
});
