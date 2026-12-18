/**
 * Convex V8 queries and mutations for Polar.sh billing entitlements and
 * idempotent webhook fulfillment.
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
} from "./_generated/server";
import { createLogger } from "./lib/logger";
import { isPolarBillingConfigured, readPolarEnv } from "./lib/polarCheckout";
import {
  CREDITS_PACK_100_AMOUNT,
  CREDITS_PACK_500_AMOUNT,
  HOST_PASS_DAILY_IMAGE_LIMIT,
  type PolarProductKind,
} from "./lib/polarWebhook";
import {
  DEFAULT_DAILY_HOST_IMAGE_LIMIT,
  getUtcDayKey,
  parseQuotaConfig,
} from "./lib/quota";

const log = createLogger("billing:mutations");

const polarProductKindValidator = v.union(
  v.literal("host_pass"),
  v.literal("credits_100"),
  v.literal("credits_500"),
);

const polarWebhookEventValidator = v.union(
  v.object({
    kind: v.literal("order.paid"),
    eventType: v.literal("order.paid"),
    orderId: v.string(),
    userId: v.optional(v.string()),
    productKind: v.optional(polarProductKindValidator),
    productId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    polarSubscriptionId: v.optional(v.string()),
  }),
  v.object({
    kind: v.literal("subscription.active"),
    eventType: v.literal("subscription.active"),
    polarSubscriptionId: v.string(),
    status: v.string(),
    userId: v.optional(v.string()),
    productKind: v.optional(polarProductKindValidator),
    productId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    eventTimestampMs: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("subscription.updated"),
    eventType: v.literal("subscription.updated"),
    polarSubscriptionId: v.string(),
    status: v.string(),
    userId: v.optional(v.string()),
    productKind: v.optional(polarProductKindValidator),
    productId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    eventTimestampMs: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("subscription.canceled"),
    eventType: v.literal("subscription.canceled"),
    polarSubscriptionId: v.string(),
    status: v.string(),
    userId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    eventTimestampMs: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("subscription.revoked"),
    eventType: v.literal("subscription.revoked"),
    polarSubscriptionId: v.string(),
    status: v.string(),
    userId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    eventTimestampMs: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("ignored"),
    eventType: v.string(),
  }),
);

function creditsForProductKind(
  productKind: PolarProductKind | undefined,
): number {
  if (productKind === "credits_100") {
    return CREDITS_PACK_100_AMOUNT;
  }
  if (productKind === "credits_500") {
    return CREDITS_PACK_500_AMOUNT;
  }
  return 0;
}

async function resolveTargetUserAndEntitlement(
  ctx: MutationCtx,
  params: {
    userId?: string;
    polarCustomerId?: string;
    polarSubscriptionId?: string;
  },
): Promise<{
  userId: Id<"users">;
  entitlement: Doc<"hostEntitlements"> | null;
} | null> {
  if (params.userId) {
    const normalizedUserId = ctx.db.normalizeId("users", params.userId);
    if (normalizedUserId) {
      const user = await ctx.db.get(normalizedUserId);
      if (user) {
        const entitlement = await ctx.db
          .query("hostEntitlements")
          .withIndex("by_user", (q) => q.eq("userId", normalizedUserId))
          .unique();
        return { userId: normalizedUserId, entitlement };
      }
    }
  }

  if (params.polarSubscriptionId) {
    const bySubscription = await ctx.db
      .query("hostEntitlements")
      .withIndex("by_polar_subscription", (q) =>
        q.eq("polarSubscriptionId", params.polarSubscriptionId),
      )
      .first();
    if (bySubscription) {
      return { userId: bySubscription.userId, entitlement: bySubscription };
    }
  }

  if (params.polarCustomerId) {
    const byCustomer = await ctx.db
      .query("hostEntitlements")
      .withIndex("by_polar_customer", (q) =>
        q.eq("polarCustomerId", params.polarCustomerId),
      )
      .first();
    if (byCustomer) {
      return { userId: byCustomer.userId, entitlement: byCustomer };
    }
  }

  return null;
}

async function upsertEntitlement(
  ctx: MutationCtx,
  existing: Doc<"hostEntitlements"> | null,
  next: {
    userId: Id<"users">;
    plan: "free" | "host_pass" | "credits";
    dailyImageLimit: number;
    creditBalance: number;
    polarCustomerId?: string;
    polarSubscriptionId?: string;
    expiresAt?: number;
    lastSubscriptionEventAt?: number;
    updatedAt: number;
  },
): Promise<void> {
  if (existing) {
    await ctx.db.patch(existing._id, {
      plan: next.plan,
      dailyImageLimit: next.dailyImageLimit,
      creditBalance: next.creditBalance,
      polarCustomerId: next.polarCustomerId,
      polarSubscriptionId: next.polarSubscriptionId,
      expiresAt: next.expiresAt,
      lastSubscriptionEventAt:
        next.lastSubscriptionEventAt ?? existing.lastSubscriptionEventAt,
      updatedAt: next.updatedAt,
    });
  } else {
    await ctx.db.insert("hostEntitlements", next);
  }
}

async function applyDowngrade(
  ctx: MutationCtx,
  target: {
    userId: Id<"users">;
    entitlement: Doc<"hostEntitlements"> | null;
  },
  params: {
    polarCustomerId?: string;
    polarSubscriptionId?: string;
    lastSubscriptionEventAt: number;
    now: number;
  },
): Promise<void> {
  const existingCreditBalance = Math.max(
    0,
    target.entitlement?.creditBalance ?? 0,
  );
  const nextPlan = existingCreditBalance > 0 ? "credits" : "free";

  // Clear expiresAt on downgrade so remaining never-expiring credits stay usable in quota evaluation.
  await upsertEntitlement(ctx, target.entitlement, {
    userId: target.userId,
    plan: nextPlan,
    dailyImageLimit: DEFAULT_DAILY_HOST_IMAGE_LIMIT,
    creditBalance: existingCreditBalance,
    polarCustomerId:
      params.polarCustomerId ?? target.entitlement?.polarCustomerId,
    polarSubscriptionId:
      params.polarSubscriptionId ?? target.entitlement?.polarSubscriptionId,
    expiresAt: undefined,
    lastSubscriptionEventAt: params.lastSubscriptionEventAt,
    updatedAt: params.now,
  });
}

/**
 * Apply a verified Polar.sh webhook event idempotently in a single transaction.
 */
export const applyPolarWebhookEvent = internalMutation({
  args: {
    webhookId: v.string(),
    webhookTimestampMs: v.optional(v.number()),
    event: polarWebhookEventValidator,
    now: v.optional(v.number()),
  },
  returns: v.object({
    duplicate: v.boolean(),
    status: v.union(v.literal("processed"), v.literal("ignored")),
  }),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();

    const existingEvent = await ctx.db
      .query("polarWebhookEvents")
      .withIndex("by_webhook_id", (q) => q.eq("webhookId", args.webhookId))
      .unique();

    if (existingEvent) {
      log.info("webhook_duplicate_ignored", {
        webhookId: args.webhookId,
        eventType: args.event.eventType,
      });
      return {
        duplicate: true,
        status: existingEvent.status,
      };
    }

    const recordEvent = async (status: "processed" | "ignored") => {
      await ctx.db.insert("polarWebhookEvents", {
        webhookId: args.webhookId,
        eventType: args.event.eventType,
        status,
        processedAt: now,
      });
      return { duplicate: false, status };
    };

    if (args.event.kind === "ignored") {
      return await recordEvent("ignored");
    }

    const target = await resolveTargetUserAndEntitlement(ctx, {
      userId: args.event.userId,
      polarCustomerId: args.event.polarCustomerId,
      polarSubscriptionId: args.event.polarSubscriptionId,
    });

    if (!target) {
      log.warn("webhook_target_user_not_found", {
        webhookId: args.webhookId,
        eventType: args.event.eventType,
      });
      return await recordEvent("ignored");
    }

    switch (args.event.kind) {
      case "order.paid": {
        const creditsToAdd = creditsForProductKind(args.event.productKind);
        if (creditsToAdd <= 0) {
          return await recordEvent("ignored");
        }

        const existing = target.entitlement;
        const hasActiveHostPass =
          existing !== null &&
          existing.plan === "host_pass" &&
          (existing.expiresAt === undefined || existing.expiresAt > now);

        const nextCreditBalance =
          Math.max(0, existing?.creditBalance ?? 0) + creditsToAdd;

        await upsertEntitlement(ctx, existing, {
          userId: target.userId,
          plan: hasActiveHostPass ? "host_pass" : "credits",
          dailyImageLimit: hasActiveHostPass
            ? existing.dailyImageLimit
            : DEFAULT_DAILY_HOST_IMAGE_LIMIT,
          creditBalance: nextCreditBalance,
          polarCustomerId:
            args.event.polarCustomerId ?? existing?.polarCustomerId,
          polarSubscriptionId: existing?.polarSubscriptionId,
          expiresAt: hasActiveHostPass ? existing.expiresAt : undefined,
          updatedAt: now,
        });

        log.info("credits_fulfilled", {
          webhookId: args.webhookId,
          productKind: args.event.productKind,
          creditsAdded: creditsToAdd,
        });
        return await recordEvent("processed");
      }

      case "subscription.active":
      case "subscription.updated": {
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        // Guard against out-of-order/retried stale subscription events.
        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          log.info("subscription_event_stale_ignored", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
          });
          return await recordEvent("ignored");
        }

        const normalizedStatus = args.event.status.trim().toLowerCase();
        if (
          args.event.kind === "subscription.active" ||
          normalizedStatus === "active" ||
          normalizedStatus === "trialing"
        ) {
          // Only grant Host Pass for Host Pass subscriptions (or unspecified productKind when unmapped).
          if (
            args.event.productKind !== undefined &&
            args.event.productKind !== "host_pass"
          ) {
            return await recordEvent("ignored");
          }

          await upsertEntitlement(ctx, existing, {
            userId: target.userId,
            plan: "host_pass",
            dailyImageLimit: HOST_PASS_DAILY_IMAGE_LIMIT,
            creditBalance: Math.max(0, existing?.creditBalance ?? 0),
            polarCustomerId:
              args.event.polarCustomerId ?? existing?.polarCustomerId,
            polarSubscriptionId: args.event.polarSubscriptionId,
            expiresAt: args.event.expiresAt ?? existing?.expiresAt,
            lastSubscriptionEventAt: effectiveEventAt,
            updatedAt: now,
          });

          log.info("host_pass_activated", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
            status: normalizedStatus,
          });
          return await recordEvent("processed");
        }

        // Only immediate terminal statuses revoke access right away; `canceled` means cancel-at-period-end.
        if (
          normalizedStatus === "revoked" ||
          normalizedStatus === "unpaid"
        ) {
          if (
            existing?.polarSubscriptionId &&
            existing.polarSubscriptionId !== args.event.polarSubscriptionId
          ) {
            log.info("subscription_downgrade_mismatched_id_ignored", {
              webhookId: args.webhookId,
              eventType: args.event.eventType,
            });
            return await recordEvent("ignored");
          }

          await applyDowngrade(ctx, target, {
            polarCustomerId: args.event.polarCustomerId,
            polarSubscriptionId: args.event.polarSubscriptionId,
            lastSubscriptionEventAt: effectiveEventAt,
            now,
          });
          log.info("host_pass_downgraded", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
            status: normalizedStatus,
          });
          return await recordEvent("processed");
        }

        if (normalizedStatus === "canceled") {
          if (
            existing &&
            (!existing.polarSubscriptionId ||
              existing.polarSubscriptionId === args.event.polarSubscriptionId)
          ) {
            await upsertEntitlement(ctx, existing, {
              userId: target.userId,
              plan: existing.plan,
              dailyImageLimit: existing.dailyImageLimit,
              creditBalance: Math.max(0, existing.creditBalance),
              polarCustomerId:
                args.event.polarCustomerId ?? existing.polarCustomerId,
              polarSubscriptionId:
                existing.polarSubscriptionId ?? args.event.polarSubscriptionId,
              expiresAt: args.event.expiresAt ?? existing.expiresAt,
              lastSubscriptionEventAt: effectiveEventAt,
              updatedAt: now,
            });
            return await recordEvent("processed");
          }
        }

        return await recordEvent("ignored");
      }

      case "subscription.canceled": {
        // In Polar, subscription.canceled means cancel-at-period-end: preserve active access
        // until expiresAt and only refresh current_period_end for the matching subscription.
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          return await recordEvent("ignored");
        }

        if (
          !existing ||
          (existing.polarSubscriptionId &&
            existing.polarSubscriptionId !== args.event.polarSubscriptionId)
        ) {
          return await recordEvent("ignored");
        }

        await upsertEntitlement(ctx, existing, {
          userId: target.userId,
          plan: existing.plan,
          dailyImageLimit: existing.dailyImageLimit,
          creditBalance: Math.max(0, existing.creditBalance),
          polarCustomerId:
            args.event.polarCustomerId ?? existing.polarCustomerId,
          polarSubscriptionId:
            existing.polarSubscriptionId ?? args.event.polarSubscriptionId,
          expiresAt: args.event.expiresAt ?? existing.expiresAt,
          lastSubscriptionEventAt: effectiveEventAt,
          updatedAt: now,
        });

        log.info("host_pass_cancel_scheduled", {
          webhookId: args.webhookId,
          eventType: args.event.eventType,
        });
        return await recordEvent("processed");
      }

      case "subscription.revoked": {
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          return await recordEvent("ignored");
        }

        // Ignore late revoke events for an older superseded subscription.
        if (
          existing?.polarSubscriptionId &&
          existing.polarSubscriptionId !== args.event.polarSubscriptionId
        ) {
          log.info("subscription_revoke_mismatched_id_ignored", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
          });
          return await recordEvent("ignored");
        }

        await applyDowngrade(ctx, target, {
          polarCustomerId: args.event.polarCustomerId,
          polarSubscriptionId: args.event.polarSubscriptionId,
          lastSubscriptionEventAt: effectiveEventAt,
          now,
        });
        log.info("host_pass_downgraded", {
          webhookId: args.webhookId,
          eventType: args.event.eventType,
        });
        return await recordEvent("processed");
      }
    }
  },
});

/**
 * Return the authenticated user's host entitlement and today's UTC usage.
 * Returns null when unauthenticated.
 */
export const getMyEntitlement = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      plan: v.union(
        v.literal("free"),
        v.literal("host_pass"),
        v.literal("credits"),
      ),
      dailyImageLimit: v.number(),
      dailyImagesUsed: v.number(),
      dailyImagesRemaining: v.number(),
      creditBalance: v.number(),
      expiresAt: v.union(v.number(), v.null()),
      isBillingConfigured: v.boolean(),
      isAnonymous: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      return null;
    }

    const now = Date.now();
    const dayKey = getUtcDayKey(now);
    const quotaConfig = parseQuotaConfig({
      DAILY_GLOBAL_IMAGE_LIMIT: process.env.DAILY_GLOBAL_IMAGE_LIMIT,
      DAILY_HOST_IMAGE_LIMIT: process.env.DAILY_HOST_IMAGE_LIMIT,
    });

    const hostEntries = await ctx.db
      .query("generationLedger")
      .withIndex("by_host_and_day", (q) =>
        q.eq("hostUserId", userId).eq("dayKey", dayKey),
      )
      .collect();

    let dailyImagesUsed = 0;
    for (const entry of hostEntries) {
      if (
        (entry.status === "succeeded" || entry.status === "reserved") &&
        !entry.cacheHit
      ) {
        dailyImagesUsed++;
      }
    }

    const entitlementDoc = await ctx.db
      .query("hostEntitlements")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    let plan: "free" | "host_pass" | "credits" = "free";
    let dailyImageLimit = quotaConfig.dailyHostImageLimit;
    let creditBalance = 0;
    let expiresAt: number | null = null;

    if (entitlementDoc) {
      creditBalance = Math.max(0, entitlementDoc.creditBalance);
      const isExpired =
        entitlementDoc.expiresAt !== undefined &&
        entitlementDoc.expiresAt <= now;

      if (entitlementDoc.plan === "host_pass" && !isExpired) {
        plan = "host_pass";
        dailyImageLimit = Math.max(0, entitlementDoc.dailyImageLimit);
        expiresAt = entitlementDoc.expiresAt ?? null;
      } else if (entitlementDoc.plan === "credits" && !isExpired) {
        plan = creditBalance > 0 ? "credits" : "free";
        dailyImageLimit = Math.max(0, entitlementDoc.dailyImageLimit);
        expiresAt = null;
      } else if (isExpired) {
        plan = creditBalance > 0 ? "credits" : "free";
        dailyImageLimit = quotaConfig.dailyHostImageLimit;
        expiresAt = null;
      } else {
        plan = "free";
        dailyImageLimit = Math.max(0, entitlementDoc.dailyImageLimit);
        expiresAt = null;
      }
    }

    const dailyImagesRemaining = Math.max(0, dailyImageLimit - dailyImagesUsed);

    return {
      plan,
      dailyImageLimit,
      dailyImagesUsed,
      dailyImagesRemaining,
      creditBalance,
      expiresAt,
      isBillingConfigured: isPolarBillingConfigured(readPolarEnv(process.env)),
      isAnonymous: Boolean(user.isAnonymous),
    };
  },
});

/**
 * Internal auth lookup used by Node checkout actions to verify a non-guest user.
 */
export const getCheckoutUser = internalQuery({
  args: {},
  returns: v.union(
    v.object({
      authenticated: v.literal(false),
    }),
    v.object({
      authenticated: v.literal(true),
      userId: v.id("users"),
      email: v.union(v.string(), v.null()),
      isAnonymous: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return { authenticated: false as const };
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      return { authenticated: false as const };
    }

    return {
      authenticated: true as const,
      userId: user._id,
      email: user.email ?? null,
      isAnonymous: Boolean(user.isAnonymous),
    };
  },
});
