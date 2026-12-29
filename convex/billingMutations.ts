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
import { recordEvent } from "./lib/events";
import { isPolarBillingConfigured, readPolarEnv } from "./lib/polarCheckout";
import {
  HOST_PASS_ONE_TIME_DURATION_MS,
  HOST_PASS_PERIOD_IMAGE_CREDITS,
  LARGE_PACK_IMAGE_CREDITS,
  PARTY_PACK_IMAGE_CREDITS,
  type ParsedPolarWebhookEvent,
  type PolarProductKind,
} from "./lib/polarWebhook";
import {
  getPassCreditBalance,
  getQuotaLimitsConfig,
  getUtcDayKey,
  isHostPassActive,
} from "./lib/quota";
import { countHostImagesToday, getHostEntitlement } from "./lib/quotaUsage";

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
    customerEmail: v.optional(v.string()),
    amountCents: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("order.refunded"),
    eventType: v.literal("order.refunded"),
    orderId: v.string(),
    refundedFraction: v.optional(v.number()),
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
    customerEmail: v.optional(v.string()),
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
    customerEmail: v.optional(v.string()),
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

type OrderPaidEvent = Extract<ParsedPolarWebhookEvent, { kind: "order.paid" }>;
type OrderRefundedEvent = Extract<
  ParsedPolarWebhookEvent,
  { kind: "order.refunded" }
>;
type WebhookOutcome = "processed" | "ignored" | "unfulfilled";

interface BillingTarget {
  userId: Id<"users">;
  entitlement: Doc<"hostEntitlements"> | null;
}

const CREDITS_BY_PRODUCT_KIND: Readonly<Record<PolarProductKind, number>> = {
  host_pass: HOST_PASS_PERIOD_IMAGE_CREDITS,
  credits_100: PARTY_PACK_IMAGE_CREDITS,
  credits_500: LARGE_PACK_IMAGE_CREDITS,
};

async function resolveTargetUserAndEntitlement(
  ctx: MutationCtx,
  params: {
    userId?: string;
    polarCustomerId?: string;
    polarSubscriptionId?: string;
    customerEmail?: string;
  },
): Promise<BillingTarget | null> {
  if (params.userId) {
    const normalizedUserId = ctx.db.normalizeId("users", params.userId);
    if (normalizedUserId) {
      const user = await ctx.db.get(normalizedUserId);
      if (user) {
        const entitlement = await getHostEntitlement(ctx, normalizedUserId);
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

  const { customerEmail } = params;
  if (customerEmail) {
    const byEmail = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", customerEmail))
      .first();
    if (byEmail) {
      return {
        userId: byEmail._id,
        entitlement: await getHostEntitlement(ctx, byEmail._id),
      };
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
    creditBalance: number;
    passCreditBalance?: number;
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
      dailyImageLimit: undefined,
      creditBalance: next.creditBalance,
      passCreditBalance: next.passCreditBalance,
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
  target: BillingTarget,
  params: {
    polarCustomerId?: string;
    polarSubscriptionId?: string;
    lastSubscriptionEventAt?: number;
    now: number;
  },
): Promise<void> {
  const existingCreditBalance = Math.max(
    0,
    target.entitlement?.creditBalance ?? 0,
  );
  const nextPlan = existingCreditBalance > 0 ? "credits" : "free";

  await upsertEntitlement(ctx, target.entitlement, {
    userId: target.userId,
    plan: nextPlan,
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

async function grantOrderCredits(
  ctx: MutationCtx,
  target: BillingTarget,
  productKind: PolarProductKind,
  event: OrderPaidEvent,
  now: number,
): Promise<void> {
  const existing = target.entitlement;
  const credits = CREDITS_BY_PRODUCT_KIND[productKind];
  const passActive = isHostPassActive(existing, now);
  const base = {
    userId: target.userId,
    plan: existing?.plan ?? ("free" as const),
    creditBalance: Math.max(0, existing?.creditBalance ?? 0),
    passCreditBalance: existing?.passCreditBalance,
    polarCustomerId: event.polarCustomerId ?? existing?.polarCustomerId,
    polarSubscriptionId: existing?.polarSubscriptionId,
    expiresAt: existing?.expiresAt,
    updatedAt: now,
  };

  if (productKind !== "host_pass") {
    await upsertEntitlement(ctx, existing, {
      ...base,
      plan: passActive ? "host_pass" : "credits",
      creditBalance: base.creditBalance + credits,
      expiresAt: passActive ? existing?.expiresAt : undefined,
    });
    return;
  }

  if (event.polarSubscriptionId) {
    await upsertEntitlement(ctx, existing, {
      ...base,
      passCreditBalance: credits,
    });
    return;
  }

  await upsertEntitlement(ctx, existing, {
    ...base,
    plan: "host_pass",
    passCreditBalance: getPassCreditBalance(existing, now) + credits,
    expiresAt:
      (passActive ? (existing?.expiresAt ?? now) : now) +
      HOST_PASS_ONE_TIME_DURATION_MS,
  });
}

async function fulfillOrder(
  ctx: MutationCtx,
  target: BillingTarget | null,
  event: OrderPaidEvent,
  now: number,
): Promise<WebhookOutcome> {
  const existingOrder = await ctx.db
    .query("polarOrders")
    .withIndex("by_order_id", (q) => q.eq("orderId", event.orderId))
    .unique();

  if (existingOrder && existingOrder.status !== "unfulfilled") {
    log.info("order_already_settled", {
      orderId: event.orderId,
      status: existingOrder.status,
    });
    return "ignored";
  }

  const { productKind } = event;
  const canFulfill = target !== null && productKind !== undefined;
  const order = {
    orderId: event.orderId,
    userId: target?.userId,
    productKind,
    productId: event.productId,
    polarSubscriptionId: event.polarSubscriptionId,
    status: canFulfill ? ("fulfilled" as const) : ("unfulfilled" as const),
    creditsGranted: canFulfill ? CREDITS_BY_PRODUCT_KIND[productKind] : 0,
    creditsRevoked: 0,
    updatedAt: now,
  };

  if (existingOrder) {
    await ctx.db.patch(existingOrder._id, order);
  } else {
    await ctx.db.insert("polarOrders", { ...order, createdAt: now });
  }

  if (!canFulfill) {
    log.error("paid_order_unfulfilled", "Paid Polar order needs attention", {
      orderId: event.orderId,
      productId: event.productId,
      reason: target ? "unknown_product" : "unknown_user",
    });
    return "unfulfilled";
  }

  await grantOrderCredits(ctx, target, productKind, event, now);
  await recordEvent(ctx, {
    name: "purchase",
    userId: target.userId,
    props: {
      productKind,
      orderId: event.orderId,
      isSubscription: event.polarSubscriptionId !== undefined,
      ...(event.amountCents !== undefined
        ? { amountCents: event.amountCents }
        : {}),
    },
  });
  log.info("order_fulfilled", {
    orderId: event.orderId,
    productKind,
    creditsGranted: order.creditsGranted,
  });
  return "processed";
}

async function revokeHostPassOrder(
  ctx: MutationCtx,
  order: Doc<"polarOrders">,
  entitlement: Doc<"hostEntitlements">,
  creditsToRevoke: number,
  isFullRefund: boolean,
  now: number,
): Promise<number> {
  if (order.polarSubscriptionId) {
    const latestPassOrder = await ctx.db
      .query("polarOrders")
      .withIndex("by_user_and_product_kind", (q) =>
        q.eq("userId", order.userId).eq("productKind", "host_pass"),
      )
      .order("desc")
      .first();
    if (latestPassOrder?._id !== order._id) {
      return 0;
    }
  }

  const available = getPassCreditBalance(entitlement, now);
  const revoked = Math.min(available, creditsToRevoke);

  if (
    isFullRefund &&
    !order.polarSubscriptionId &&
    entitlement.expiresAt !== undefined
  ) {
    const expiresAt = entitlement.expiresAt - HOST_PASS_ONE_TIME_DURATION_MS;
    if (expiresAt <= now) {
      await applyDowngrade(
        ctx,
        { userId: entitlement.userId, entitlement },
        { now },
      );
      return revoked;
    }
    await ctx.db.patch(entitlement._id, { expiresAt });
  }

  await ctx.db.patch(entitlement._id, {
    passCreditBalance: available - revoked,
    updatedAt: now,
  });
  return revoked;
}

async function refundOrder(
  ctx: MutationCtx,
  event: OrderRefundedEvent,
  now: number,
): Promise<WebhookOutcome> {
  const order = await ctx.db
    .query("polarOrders")
    .withIndex("by_order_id", (q) => q.eq("orderId", event.orderId))
    .unique();
  const isFullRefund = event.refundedFraction === 1;

  if (!order) {
    if (isFullRefund) {
      await ctx.db.insert("polarOrders", {
        orderId: event.orderId,
        status: "refunded",
        creditsGranted: 0,
        creditsRevoked: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
    log.error("refund_for_unknown_order", "No fulfilled order to revoke", {
      orderId: event.orderId,
    });
    return "unfulfilled";
  }

  if (event.refundedFraction === undefined) {
    log.error("refund_amount_unreadable", "Refund needs manual review", {
      orderId: event.orderId,
    });
    return "unfulfilled";
  }

  const targetRevoked = Math.ceil(order.creditsGranted * event.refundedFraction);
  const creditsToRevoke = Math.max(0, targetRevoked - order.creditsRevoked);
  const entitlement = order.userId
    ? await getHostEntitlement(ctx, order.userId)
    : null;
  let revoked = 0;

  if (entitlement && creditsToRevoke > 0) {
    if (order.productKind === "host_pass") {
      revoked = await revokeHostPassOrder(
        ctx,
        order,
        entitlement,
        creditsToRevoke,
        isFullRefund,
        now,
      );
    } else {
      revoked = Math.min(Math.max(0, entitlement.creditBalance), creditsToRevoke);
      const creditBalance = Math.max(0, entitlement.creditBalance) - revoked;
      await ctx.db.patch(entitlement._id, {
        creditBalance,
        plan:
          entitlement.plan === "credits" && creditBalance === 0
            ? "free"
            : entitlement.plan,
        updatedAt: now,
      });
    }
  }

  await ctx.db.patch(order._id, {
    status:
      isFullRefund || order.status === "refunded"
        ? "refunded"
        : order.status === "unfulfilled"
          ? "unfulfilled"
          : "partially_refunded",
    creditsRevoked: Math.max(order.creditsRevoked, targetRevoked),
    updatedAt: now,
  });
  log.info("order_refunded", {
    orderId: event.orderId,
    productKind: order.productKind,
    refundedFraction: event.refundedFraction,
    creditsRevoked: revoked,
    creditsAlreadySpent: creditsToRevoke - revoked,
  });
  return "processed";
}

export const applyPolarWebhookEvent = internalMutation({
  args: {
    webhookId: v.string(),
    webhookTimestampMs: v.optional(v.number()),
    event: polarWebhookEventValidator,
    now: v.optional(v.number()),
  },
  returns: v.object({
    duplicate: v.boolean(),
    status: v.union(
      v.literal("processed"),
      v.literal("ignored"),
      v.literal("unfulfilled"),
    ),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ duplicate: boolean; status: WebhookOutcome }> => {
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

    const settleWebhook = async (status: WebhookOutcome) => {
      if (status !== "unfulfilled") {
        await ctx.db.insert("polarWebhookEvents", {
          webhookId: args.webhookId,
          eventType: args.event.eventType,
          status,
          processedAt: now,
        });
      }
      return { duplicate: false, status };
    };

    if (args.event.kind === "ignored") {
      return await settleWebhook("ignored");
    }

    if (args.event.kind === "order.refunded") {
      return await settleWebhook(await refundOrder(ctx, args.event, now));
    }

    const target = await resolveTargetUserAndEntitlement(ctx, {
      userId: args.event.userId,
      polarCustomerId: args.event.polarCustomerId,
      polarSubscriptionId: args.event.polarSubscriptionId,
      customerEmail:
        "customerEmail" in args.event ? args.event.customerEmail : undefined,
    });

    if (args.event.kind === "order.paid") {
      return await settleWebhook(
        await fulfillOrder(ctx, target, args.event, now),
      );
    }

    if (!target) {
      log.warn("webhook_target_user_not_found", {
        webhookId: args.webhookId,
        eventType: args.event.eventType,
      });
      return await settleWebhook(
        args.event.kind === "subscription.active" ? "unfulfilled" : "ignored",
      );
    }

    switch (args.event.kind) {
      case "subscription.active":
      case "subscription.updated": {
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          log.info("subscription_event_stale_ignored", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
          });
          return await settleWebhook("ignored");
        }

        const normalizedStatus = args.event.status.trim().toLowerCase();
        if (
          args.event.kind === "subscription.active" ||
          normalizedStatus === "active" ||
          normalizedStatus === "trialing"
        ) {
          if (
            args.event.productKind !== undefined &&
            args.event.productKind !== "host_pass"
          ) {
            return await settleWebhook("ignored");
          }

          await upsertEntitlement(ctx, existing, {
            userId: target.userId,
            plan: "host_pass",
            creditBalance: Math.max(0, existing?.creditBalance ?? 0),
            passCreditBalance:
              existing?.passCreditBalance ?? HOST_PASS_PERIOD_IMAGE_CREDITS,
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
          return await settleWebhook("processed");
        }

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
            return await settleWebhook("ignored");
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
          return await settleWebhook("processed");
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
              creditBalance: Math.max(0, existing.creditBalance),
              passCreditBalance: existing.passCreditBalance,
              polarCustomerId:
                args.event.polarCustomerId ?? existing.polarCustomerId,
              polarSubscriptionId:
                existing.polarSubscriptionId ?? args.event.polarSubscriptionId,
              expiresAt: args.event.expiresAt ?? existing.expiresAt,
              lastSubscriptionEventAt: effectiveEventAt,
              updatedAt: now,
            });
            return await settleWebhook("processed");
          }
        }

        return await settleWebhook("ignored");
      }

      case "subscription.canceled": {
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          return await settleWebhook("ignored");
        }

        if (
          !existing ||
          (existing.polarSubscriptionId &&
            existing.polarSubscriptionId !== args.event.polarSubscriptionId)
        ) {
          return await settleWebhook("ignored");
        }

        await upsertEntitlement(ctx, existing, {
          userId: target.userId,
          plan: existing.plan,
          creditBalance: Math.max(0, existing.creditBalance),
          passCreditBalance: existing.passCreditBalance,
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
        return await settleWebhook("processed");
      }

      case "subscription.revoked": {
        const existing = target.entitlement;
        const effectiveEventAt =
          args.event.eventTimestampMs ?? args.webhookTimestampMs ?? now;

        if (
          existing?.lastSubscriptionEventAt !== undefined &&
          effectiveEventAt < existing.lastSubscriptionEventAt
        ) {
          return await settleWebhook("ignored");
        }

        if (
          existing?.polarSubscriptionId &&
          existing.polarSubscriptionId !== args.event.polarSubscriptionId
        ) {
          log.info("subscription_revoke_mismatched_id_ignored", {
            webhookId: args.webhookId,
            eventType: args.event.eventType,
          });
          return await settleWebhook("ignored");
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
        return await settleWebhook("processed");
      }
    }
  },
});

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
      passCreditBalance: v.number(),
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
    const { dailyHostImageLimit } = getQuotaLimitsConfig();
    const dailyImagesUsed = await countHostImagesToday(ctx, userId, dayKey);
    const entitlement = await getHostEntitlement(ctx, userId);
    const creditBalance = Math.max(0, entitlement?.creditBalance ?? 0);
    const passActive = isHostPassActive(entitlement, now);

    return {
      plan: passActive
        ? ("host_pass" as const)
        : creditBalance > 0
          ? ("credits" as const)
          : ("free" as const),
      dailyImageLimit: dailyHostImageLimit,
      dailyImagesUsed,
      dailyImagesRemaining: Math.max(0, dailyHostImageLimit - dailyImagesUsed),
      creditBalance,
      passCreditBalance: getPassCreditBalance(entitlement, now),
      expiresAt: passActive ? (entitlement?.expiresAt ?? null) : null,
      isBillingConfigured: isPolarBillingConfigured(readPolarEnv(process.env)),
      isAnonymous: Boolean(user.isAnonymous),
    };
  },
});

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
