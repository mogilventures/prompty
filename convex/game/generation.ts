import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { IMAGE_CACHE_TTL_MS } from "../generate/providers";
import { recordEvent } from "../lib/events";
import {
  DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT,
  DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT,
  evaluateGenerationQuota,
  getPassCreditBalance,
  isHostPassActive,
  isPaidHost,
} from "../lib/quota";
import {
  countGlobalImagesToday,
  countGuestHostImagesToday,
  countGuestSoloImagesToday,
  countHostImagesToday,
  getHostEntitlement,
  isGuestMultiplayerHost,
  isGuestSoloHost,
} from "../lib/quotaUsage";
import { comedyLensValidator } from "../lib/comedyLens";
import { isRoomWorkSafe } from "../lib/moderation";
import { NO_PROMPTS_MESSAGE } from "../lib/gameLogic";
import { gameLog } from "../lib/logger";

const log = gameLog.generation;

async function getGeneratingRoundId(
  ctx: MutationCtx,
  promptId: Id<"prompts">
): Promise<Id<"rounds"> | null> {
  const prompt = await ctx.db.get(promptId);
  const round = prompt ? await ctx.db.get(prompt.roundId) : null;
  return round?.status === "generating" ? round._id : null;
}

async function scheduleEarlyTransition(
  ctx: MutationCtx,
  round: Doc<"rounds">
): Promise<void> {
  if (round.scheduledTransitionId) {
    try {
      await ctx.scheduler.cancel(round.scheduledTransitionId);
    } catch (error) {
      log.warn("could_not_cancel_transition", { roundId: round._id, error });
    }
  }

  const scheduledTransitionId = await ctx.scheduler.runAfter(
    500,
    internal.game.transitionPhase,
    { roundId: round._id, expectedStatus: "generating" }
  );
  await ctx.db.patch(round._id, {
    scheduledTransitionId,
    generationCompletedAt: Date.now(),
  });
  log.info("early_transition_scheduled", { roundId: round._id });
}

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
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const roundId = await getGeneratingRoundId(ctx, args.promptId);
    if (!roundId) {
      if (args.metadata?.cacheHit !== true) {
        await ctx.storage.delete(args.storageId);
      }
      log.warn("late_image_rejected", { promptId: args.promptId });
      return false;
    }

    await ctx.db.insert("generatedImages", {
      promptId: args.promptId,
      imageUrl: args.imageUrl,
      storageId: args.storageId,
      metadata: args.metadata,
      generatedAt: args.generatedAt || Date.now(),
    });
    await ctx.runMutation(internal.game.incrementGenerationProgress, { roundId });

    log.info("image_stored", { promptId: args.promptId });
    return true;
  },
});

export const storeImageError = internalMutation({
  args: {
    promptId: v.id("prompts"),
    error: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const roundId = await getGeneratingRoundId(ctx, args.promptId);
    if (!roundId) {
      log.warn("late_image_error_rejected", { promptId: args.promptId });
      return null;
    }

    await ctx.db.insert("generatedImages", {
      promptId: args.promptId,
      imageUrl: `/placeholder.svg?text=${encodeURIComponent("Error: " + args.error.substring(0, 20))}`,
      error: args.error,
      generatedAt: Date.now(),
    });
    await ctx.runMutation(internal.game.incrementGenerationProgress, { roundId });

    log.error("image_error_stored", args.error, { promptId: args.promptId });
    return null;
  },
});

export const markGenerationComplete = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.roundId, {
      generationCompletedAt: Date.now(),
    });

    await ctx.runMutation(internal.game.checkAllImagesGenerated, {
      roundId: args.roundId,
    });

    log.info("generation_marked_complete", { roundId: args.roundId });
    return null;
  },
});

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

    const round = await ctx.db.get(args.roundId);
    if (round?.status === "generating") {
      await scheduleEarlyTransition(ctx, round);
    }
    return null;
  },
});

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

    await ctx.runMutation(internal.game.checkAllImagesGenerated, {
      roundId: args.roundId,
    });

    return null;
  },
});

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

    if (expected > 0 && completed >= expected) {
      await scheduleEarlyTransition(ctx, round);
    }

    return null;
  },
});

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

    const prompts = await ctx.runQuery(internal.game.getPromptsForRound, {
      roundId: args.roundId,
    });

    if (prompts.length > 0) {
      log.info("prompts_found_triggering_ai", {
        roundId: args.roundId,
        promptCount: prompts.length,
      });
      await ctx.scheduler.runAfter(0, internal.ai.generateAIImages, {
        roundId: args.roundId,
      });
    } else if (retryCount < maxRetries) {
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
      log.error("max_retries_reached", "No prompts found after max retries", {
        roundId: args.roundId,
        maxRetries,
      });

      await ctx.db.patch(args.roundId, {
        generationError: NO_PROMPTS_MESSAGE,
        generationCompletedAt: Date.now(),
        generationExpectedCount: 0,
        generationCompletedCount: 0,
      });

      await ctx.scheduler.runAfter(2000, internal.game.transitionPhase, {
        roundId: args.roundId,
        expectedStatus: "generating",
      });
    }

    return null;
  },
});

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
      status: v.string(),
      phaseEndTime: v.optional(v.number()),
      questionCardId: v.id("questionCards"),
      questionText: v.string(),
      workSafeStrict: v.boolean(),
    })
  ),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round) return null;

    const room = await ctx.db.get(round.roomId);
    if (!room) return null;

    const questionCard = await ctx.db.get(round.questionCardId);
    const questionText = round.customPromptText ?? questionCard?.text;
    if (!questionText) return null;

    return {
      _id: round._id,
      roomId: round.roomId,
      hostUserId: room.hostId,
      status: round.status,
      phaseEndTime: round.phaseEndTime,
      questionCardId: round.questionCardId,
      questionText,
      workSafeStrict: isRoomWorkSafe(room.settings),
    };
  },
});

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

export const getQuotaUsageAndEntitlement = internalQuery({
  args: {
    hostUserId: v.id("users"),
    dayKey: v.string(),
  },
  returns: v.object({
    globalUsedToday: v.number(),
    paidGlobalUsedToday: v.number(),
    guestSoloUsedToday: v.number(),
    guestHostUsedToday: v.number(),
    hostUsedToday: v.number(),
    entitlement: v.union(
      v.null(),
      v.object({
        plan: v.union(
          v.literal("free"),
          v.literal("host_pass"),
          v.literal("credits")
        ),
        creditBalance: v.number(),
        passCreditBalance: v.optional(v.number()),
        expiresAt: v.optional(v.number()),
      })
    ),
  }),
  handler: async (ctx, args) => {
    const entitlement = await getHostEntitlement(ctx, args.hostUserId);
    return {
      globalUsedToday: await countGlobalImagesToday(ctx, args.dayKey, false),
      paidGlobalUsedToday: await countGlobalImagesToday(ctx, args.dayKey, true),
      guestSoloUsedToday: await countGuestSoloImagesToday(ctx, args.dayKey),
      guestHostUsedToday: await countGuestHostImagesToday(ctx, args.dayKey),
      hostUsedToday: await countHostImagesToday(
        ctx,
        args.hostUserId,
        args.dayKey
      ),
      entitlement: entitlement && {
        plan: entitlement.plan,
        creditBalance: entitlement.creditBalance,
        passCreditBalance: entitlement.passCreditBalance,
        expiresAt: entitlement.expiresAt,
      },
    };
  },
});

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
    isGuestSolo: v.optional(v.boolean()),
    isGuestHost: v.optional(v.boolean()),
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
    const room =
      args.isGuestSolo === undefined || args.isGuestHost === undefined
        ? await ctx.db.get(args.roomId)
        : null;
    const isGuestSolo =
      args.isGuestSolo ??
      (await isGuestSoloHost(ctx, room, args.hostUserId));
    const isGuestHost =
      !isGuestSolo &&
      (args.isGuestHost ??
        (await isGuestMultiplayerHost(ctx, room, args.hostUserId)));

    const ledgerId = await ctx.db.insert("generationLedger", {
      dayKey: args.dayKey,
      hostUserId: args.hostUserId,
      roomId: args.roomId,
      roundId: args.roundId,
      provider: args.provider,
      model: args.model,
      estimatedCostUsd: args.estimatedCostUsd,
      cacheHit: args.cacheHit,
      ...(isGuestSolo ? { isGuestSolo: true } : {}),
      ...(isGuestHost ? { isGuestHost: true } : {}),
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
    dailyPaidGlobalImageLimit: v.number(),
    dailyHostImageLimit: v.number(),
    dailyGuestSoloImageLimit: v.optional(v.number()),
    dailyGuestHostImageLimit: v.optional(v.number()),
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
    const room = await ctx.db.get(args.roomId);
    const isGuestSolo = await isGuestSoloHost(ctx, room, args.hostUserId);
    const isGuestHost =
      !isGuestSolo && (await isGuestMultiplayerHost(ctx, room, args.hostUserId));
    const dailyGuestSoloImageLimit =
      args.dailyGuestSoloImageLimit ?? DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT;
    const dailyGuestHostImageLimit =
      args.dailyGuestHostImageLimit ?? DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT;
    const entitlement = await getHostEntitlement(ctx, args.hostUserId);
    const isPaid = !isGuestSolo && !isGuestHost && isPaidHost(entitlement, now);
    let runningGlobalUsed =
      isGuestSolo || isGuestHost
        ? 0
        : await countGlobalImagesToday(ctx, args.dayKey, isPaid);
    let runningGuestSoloUsed = isGuestSolo
      ? await countGuestSoloImagesToday(ctx, args.dayKey)
      : 0;
    let runningGuestHostUsed = isGuestHost
      ? await countGuestHostImagesToday(ctx, args.dayKey)
      : 0;
    let runningHostUsed = await countHostImagesToday(
      ctx,
      args.hostUserId,
      args.dayKey
    );
    const runningEntitlement = entitlement && {
      plan: entitlement.plan,
      creditBalance: entitlement.creditBalance,
      passCreditBalance: getPassCreditBalance(entitlement, now),
      expiresAt: entitlement.expiresAt,
    };

    let blockedCount = 0;
    let blockReason: string | undefined;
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
        guestSoloUsedToday: runningGuestSoloUsed,
        guestHostUsedToday: runningGuestHostUsed,
        hostUsedToday: runningHostUsed,
        isGuestSolo,
        isGuestHost,
        entitlement: runningEntitlement,
        config: {
          dailyGlobalImageLimit: args.dailyGlobalImageLimit,
          dailyPaidGlobalImageLimit: args.dailyPaidGlobalImageLimit,
          dailyHostImageLimit: args.dailyHostImageLimit,
          dailyGuestSoloImageLimit,
          dailyGuestHostImageLimit,
        },
        now,
        cacheHit: false,
      });

      if (decision.allowed === false) {
        blockedCount++;
        blockReason ??= decision.reason;
        const ledgerId = await ctx.db.insert("generationLedger", {
          dayKey: args.dayKey,
          hostUserId: args.hostUserId,
          roomId: args.roomId,
          roundId: args.roundId,
          provider: "quota",
          model: args.model,
          estimatedCostUsd: 0,
          cacheHit: false,
          ...(isGuestSolo ? { isGuestSolo: true } : {}),
          ...(isGuestHost ? { isGuestHost: true } : {}),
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
        ...(isGuestSolo ? { isGuestSolo: true } : {}),
        ...(isGuestHost ? { isGuestHost: true } : {}),
        status: "reserved",
        isPaid: isPaid ? true : undefined,
        creditSource: decision.creditSource,
        createdAt: now,
      });

      if (isGuestSolo) {
        runningGuestSoloUsed++;
      } else if (isGuestHost) {
        runningGuestHostUsed++;
      } else {
        runningGlobalUsed++;
      }
      runningHostUsed++;
      if (runningEntitlement && decision.creditSource === "host_pass") {
        runningEntitlement.passCreditBalance--;
      } else if (runningEntitlement && decision.creditSource === "prepaid") {
        runningEntitlement.creditBalance--;
      }

      reservations.push({
        promptId,
        allowed: true,
        ledgerId,
        usesCredit: decision.usesCredit,
      });
    }

    if (entitlement && runningEntitlement) {
      await ctx.db.patch(entitlement._id, {
        creditBalance: runningEntitlement.creditBalance,
        ...(isHostPassActive(entitlement, now)
          ? { passCreditBalance: runningEntitlement.passCreditBalance }
          : {}),
        updatedAt: now,
      });
    }

    if (blockedCount > 0) {
      await recordEvent(ctx, {
        name: "quota_blocked",
        userId: args.hostUserId,
        roomId: args.roomId,
        props: {
          stage: "generation",
          reason: blockReason ?? "unknown",
          blockedImages: blockedCount,
        },
      });
    }

    return reservations;
  },
});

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
      const entitlement = await getHostEntitlement(ctx, entry.hostUserId);

      if (entitlement && entry.creditSource === "host_pass") {
        if (entitlement.passCreditBalance !== undefined) {
          await ctx.db.patch(entitlement._id, {
            passCreditBalance: entitlement.passCreditBalance + 1,
            updatedAt: Date.now(),
          });
        }
      } else if (entitlement && entry.creditSource === "prepaid") {
        await ctx.db.patch(entitlement._id, {
          creditBalance: entitlement.creditBalance + 1,
          updatedAt: Date.now(),
        });
      }
    }

    return null;
  },
});

export const getPromptsForRound = internalQuery({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.array(
    v.object({
      _id: v.id("prompts"),
      _creationTime: v.number(),
      text: v.string(),
      lens: v.optional(comedyLensValidator),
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
