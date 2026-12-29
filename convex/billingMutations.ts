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
  type CreditSource,
} from "./lib/quota";
import {
  countHostImagesToday,
  getHostEntitlement,
  listReservedCredits,
} from "./lib/quotaUsage";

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
    periodEnd: v.optional(v.number()),
    customerEmail: v.optional(v.string()),
    amountCents: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("order.refunded"),
    eventType: v.literal("order.refunded"),
    orderId: v.string(),
    userId: v.optional(v.string()),
    productKind: v.optional(polarProductKindValidator),
    productId: v.optional(v.string()),
    polarCustomerId: v.optional(v.string()),
    polarSubscriptionId: v.optional(v.string()),
    periodEnd: v.optional(v.number()),
    customerEmail: v.optional(v.string()),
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
type OneTimePass = NonNullable<
  Doc<"hostEntitlements">["oneTimePasses"]
>[number];
type SubscriptionActivationEvent = Extract<
  ParsedPolarWebhookEvent,
  { kind: "subscription.active" | "subscription.updated" }
>;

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
    passPeriodId?: Id<"hostPassPeriods">;
    oneTimePasses?: OneTimePass[];
    polarCustomerId?: string;
    polarSubscriptionId?: string;
    expiresAt?: number;
    lastSubscriptionEventAt?: number;
    updatedAt: number;
  },
): Promise<void> {
  if (existing) {
    await ctx.db.patch(existing._id, {
      ...next,
      dailyImageLimit: undefined,
      lastSubscriptionEventAt:
        next.lastSubscriptionEventAt ?? existing.lastSubscriptionEventAt,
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

async function listPassPeriods(
  ctx: MutationCtx,
  polarSubscriptionId: string,
): Promise<Doc<"hostPassPeriods">[]> {
  return await ctx.db
    .query("hostPassPeriods")
    .withIndex("by_polar_subscription", (q) =>
      q.eq("polarSubscriptionId", polarSubscriptionId),
    )
    .collect();
}

function findPassPeriod(
  periods: Doc<"hostPassPeriods">[],
  orderId: string,
  periodEnd: number | undefined,
): Doc<"hostPassPeriods"> | undefined {
  return (
    periods.find((period) => period.orderId === orderId) ??
    periods.find(
      (period) =>
        period.periodEnd !== undefined && period.periodEnd === periodEnd,
    ) ??
    periods.find(
      (period) =>
        period.orderId === undefined &&
        (period.periodEnd === undefined || periodEnd === undefined),
    )
  );
}

async function claimPassPeriod(
  ctx: MutationCtx,
  params: {
    polarSubscriptionId: string;
    orderId: string;
    periodEnd?: number;
    now: number;
  },
): Promise<{
  periodId: Id<"hostPassPeriods">;
  claim: "new" | "already_credited" | "covered_by_other_order";
  isRenewal: boolean;
}> {
  const { polarSubscriptionId, orderId, periodEnd, now } = params;
  const periods = await listPassPeriods(ctx, polarSubscriptionId);
  const isRenewal = periods.length > 0;
  const period = findPassPeriod(periods, orderId, periodEnd);
  if (!period) {
    const periodId = await ctx.db.insert("hostPassPeriods", {
      polarSubscriptionId,
      orderId,
      periodEnd,
      createdAt: now,
    });
    return { periodId, claim: "new", isRenewal };
  }
  if (period.orderId !== undefined && period.orderId !== orderId) {
    return {
      periodId: period._id,
      claim: "covered_by_other_order",
      isRenewal,
    };
  }
  await ctx.db.patch(period._id, {
    orderId,
    periodEnd: period.periodEnd ?? periodEnd,
  });
  return { periodId: period._id, claim: "already_credited", isRenewal };
}

async function voidReservedPassCredits(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  for (const entry of await listReservedCredits(ctx, userId, "host_pass")) {
    await ctx.db.patch(entry._id, { creditSource: undefined });
  }
}

async function isPassOrderSuperseded(
  ctx: MutationCtx,
  existing: Doc<"hostEntitlements"> | null,
  event: OrderPaidEvent,
  isRenewal: boolean,
  now: number,
): Promise<boolean> {
  const { periodEnd } = event;
  if (periodEnd !== undefined && periodEnd <= now) {
    return true;
  }
  if (!existing) {
    return false;
  }

  if (periodEnd !== undefined) {
    const heldPeriod = existing.passPeriodId
      ? await ctx.db.get(existing.passPeriodId)
      : null;
    if (heldPeriod?.periodEnd !== undefined && periodEnd < heldPeriod.periodEnd) {
      return true;
    }
    const expiryIsFromSubscription = !existing.oneTimePasses?.length;
    if (
      expiryIsFromSubscription &&
      existing.expiresAt !== undefined &&
      periodEnd < existing.expiresAt
    ) {
      return true;
    }
  }

  return (
    isRenewal &&
    isHostPassActive(existing, now) &&
    existing.polarSubscriptionId !== undefined &&
    existing.polarSubscriptionId !== event.polarSubscriptionId
  );
}

async function grantOrderCredits(
  ctx: MutationCtx,
  target: BillingTarget,
  productKind: PolarProductKind,
  event: OrderPaidEvent,
  isFullyRefunded: boolean,
  now: number,
): Promise<number> {
  const existing = target.entitlement;
  const credits = CREDITS_BY_PRODUCT_KIND[productKind];
  const passActive = isHostPassActive(existing, now);
  const base = {
    userId: target.userId,
    plan: existing?.plan ?? ("free" as const),
    creditBalance: Math.max(0, existing?.creditBalance ?? 0),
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
    return credits;
  }

  if (event.polarSubscriptionId) {
    const { periodId, claim, isRenewal } = await claimPassPeriod(ctx, {
      polarSubscriptionId: event.polarSubscriptionId,
      orderId: event.orderId,
      periodEnd: event.periodEnd,
      now,
    });
    if (claim === "covered_by_other_order") {
      return 0;
    }
    if (claim === "new" && !isFullyRefunded) {
      if (await isPassOrderSuperseded(ctx, existing, event, isRenewal, now)) {
        log.warn("superseded_pass_order_not_credited", {
          orderId: event.orderId,
          polarSubscriptionId: event.polarSubscriptionId,
        });
        return 0;
      }
      await voidReservedPassCredits(ctx, target.userId);
      await upsertEntitlement(ctx, existing, {
        ...base,
        passCreditBalance: credits,
        passPeriodId: periodId,
        oneTimePasses: undefined,
      });
    }
    return credits;
  }

  if (!passActive) {
    await voidReservedPassCredits(ctx, target.userId);
  }
  const startsAt = passActive ? (existing?.expiresAt ?? now) : now;
  const expiresAt = startsAt + HOST_PASS_ONE_TIME_DURATION_MS;
  await upsertEntitlement(ctx, existing, {
    ...base,
    plan: "host_pass",
    passCreditBalance: getPassCreditBalance(existing, now) + credits,
    passPeriodId: passActive ? existing?.passPeriodId : undefined,
    oneTimePasses: [
      ...(passActive ? (existing?.oneTimePasses ?? []) : []),
      { orderId: event.orderId, credits, startsAt, expiresAt },
    ],
    expiresAt,
  });
  return credits;
}

async function findOrder(
  ctx: MutationCtx,
  orderId: string,
): Promise<Doc<"polarOrders"> | null> {
  return await ctx.db
    .query("polarOrders")
    .withIndex("by_order_id", (q) => q.eq("orderId", orderId))
    .unique();
}

async function saveOrder(
  ctx: MutationCtx,
  existing: Doc<"polarOrders"> | null,
  order: Omit<Doc<"polarOrders">, "_id" | "_creationTime" | "createdAt">,
): Promise<Doc<"polarOrders">> {
  const orderDocId =
    existing?._id ??
    (await ctx.db.insert("polarOrders", {
      ...order,
      createdAt: order.updatedAt,
    }));
  if (existing) {
    await ctx.db.patch(existing._id, order);
  }
  const saved = await ctx.db.get(orderDocId);
  if (!saved) {
    throw new Error(`Polar order ${order.orderId} was not saved`);
  }
  return saved;
}

function isOrderSettled(order: Doc<"polarOrders">): boolean {
  return (
    order.status === "fulfilled" ||
    order.status === "partially_refunded" ||
    (order.status === "refunded" && order.creditsGranted > 0)
  );
}

async function fulfillOrder(
  ctx: MutationCtx,
  target: BillingTarget | null,
  event: OrderPaidEvent,
  now: number,
): Promise<WebhookOutcome> {
  const existingOrder = await findOrder(ctx, event.orderId);
  const isFullyRefunded = existingOrder?.status === "refunded";
  const isSubscriptionPass =
    event.productKind === "host_pass" &&
    event.polarSubscriptionId !== undefined;
  const { productKind } = event;
  const canFulfill = target !== null && productKind !== undefined;

  if (
    existingOrder &&
    (isOrderSettled(existingOrder) ||
      (isFullyRefunded && !(canFulfill && isSubscriptionPass)))
  ) {
    log.info("order_already_settled", {
      orderId: event.orderId,
      status: existingOrder.status,
    });
    return "ignored";
  }

  const order = {
    orderId: event.orderId,
    userId: target?.userId,
    productKind,
    productId: event.productId,
    polarSubscriptionId: event.polarSubscriptionId,
    creditsRevoked: existingOrder?.creditsRevoked ?? 0,
    updatedAt: now,
  };

  if (!canFulfill) {
    await saveOrder(ctx, existingOrder, {
      ...order,
      status: "unfulfilled",
      creditsGranted: 0,
    });
    log.error("paid_order_unfulfilled", "Paid Polar order needs attention", {
      orderId: event.orderId,
      productId: event.productId,
      reason: target ? "unknown_product" : "unknown_user",
    });
    return "unfulfilled";
  }

  const creditsGranted = await grantOrderCredits(
    ctx,
    target,
    productKind,
    event,
    isFullyRefunded,
    now,
  );
  const savedOrder = await saveOrder(ctx, existingOrder, {
    ...order,
    status: "fulfilled",
    creditsGranted,
  });
  if (savedOrder.refundedFraction !== undefined) {
    await applyRefund(ctx, savedOrder, savedOrder.refundedFraction, now);
  }

  if (!isFullyRefunded) {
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
  }
  log.info("order_fulfilled", {
    orderId: event.orderId,
    productKind,
    creditsGranted,
    refundedFraction: savedOrder.refundedFraction,
  });
  return "processed";
}

async function takeBackCredits(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    source: CreditSource;
    balance: number;
    newerCredits: number;
    creditsToRevoke: number;
  },
): Promise<{ balance: number; revoked: number }> {
  const reserved = await listReservedCredits(ctx, params.userId, params.source);
  const refundable = Math.max(
    0,
    params.balance + reserved.length - params.newerCredits,
  );
  const revoked = Math.min(refundable, params.creditsToRevoke);
  const fromBalance = Math.min(params.balance, revoked);
  for (const entry of reserved.slice(0, revoked - fromBalance)) {
    await ctx.db.patch(entry._id, { creditSource: undefined });
  }
  return { balance: params.balance - fromBalance, revoked };
}

function sumPassCredits(passes: OneTimePass[]): number {
  return passes.reduce((total, pass) => total + pass.credits, 0);
}

async function revokeSubscriptionPass(
  ctx: MutationCtx,
  order: Doc<"polarOrders">,
  entitlement: Doc<"hostEntitlements">,
  creditsToRevoke: number,
  now: number,
): Promise<number> {
  const period = entitlement.passPeriodId
    ? await ctx.db.get(entitlement.passPeriodId)
    : null;
  if (period?.orderId !== order.orderId) {
    return 0;
  }

  const { balance, revoked } = await takeBackCredits(ctx, {
    userId: entitlement.userId,
    source: "host_pass",
    balance: Math.max(0, entitlement.passCreditBalance ?? 0),
    newerCredits: sumPassCredits(entitlement.oneTimePasses ?? []),
    creditsToRevoke,
  });
  await ctx.db.patch(entitlement._id, {
    passCreditBalance: balance,
    updatedAt: now,
  });
  return revoked;
}

async function revokeOneTimePass(
  ctx: MutationCtx,
  order: Doc<"polarOrders">,
  entitlement: Doc<"hostEntitlements">,
  creditsToRevoke: number,
  isFullRefund: boolean,
  now: number,
): Promise<number> {
  const passes = entitlement.oneTimePasses ?? [];
  const passIndex = passes.findIndex((pass) => pass.orderId === order.orderId);
  if (passIndex === -1) {
    return 0;
  }
  const pass = passes[passIndex];
  const olderPasses = passes.slice(0, passIndex);
  const newerPasses = passes.slice(passIndex + 1);

  const { balance, revoked } = await takeBackCredits(ctx, {
    userId: entitlement.userId,
    source: "host_pass",
    balance: Math.max(0, entitlement.passCreditBalance ?? 0),
    newerCredits: sumPassCredits(newerPasses),
    creditsToRevoke,
  });

  if (!isFullRefund) {
    await ctx.db.patch(entitlement._id, {
      passCreditBalance: balance,
      oneTimePasses: [
        ...olderPasses,
        { ...pass, credits: pass.credits - creditsToRevoke },
        ...newerPasses,
      ],
      updatedAt: now,
    });
    return revoked;
  }

  const unusedMs = Math.max(0, pass.expiresAt - Math.max(now, pass.startsAt));
  const lastPassExpiry = passes[passes.length - 1].expiresAt;
  const passesSetExpiry = entitlement.expiresAt === lastPassExpiry;
  const expiresAt = passesSetExpiry
    ? lastPassExpiry - unusedMs
    : entitlement.expiresAt;

  if (passesSetExpiry && lastPassExpiry - unusedMs <= now) {
    await voidReservedPassCredits(ctx, entitlement.userId);
    await applyDowngrade(
      ctx,
      { userId: entitlement.userId, entitlement },
      { now },
    );
    await ctx.db.patch(entitlement._id, {
      passCreditBalance: undefined,
      oneTimePasses: undefined,
    });
    return revoked;
  }

  await ctx.db.patch(entitlement._id, {
    passCreditBalance: balance,
    expiresAt,
    oneTimePasses: [
      ...olderPasses,
      ...newerPasses.map((newer) => ({
        ...newer,
        startsAt: newer.startsAt - unusedMs,
        expiresAt: newer.expiresAt - unusedMs,
      })),
    ],
    updatedAt: now,
  });
  return revoked;
}

async function applyRefund(
  ctx: MutationCtx,
  order: Doc<"polarOrders">,
  eventFraction: number,
  now: number,
): Promise<void> {
  const refundedFraction = Math.max(order.refundedFraction ?? 0, eventFraction);
  const isFullRefund = refundedFraction === 1;
  const netCredits = Math.round(order.creditsGranted * (1 - refundedFraction));
  const targetRevoked = order.creditsGranted - netCredits;
  const creditsToRevoke = Math.max(0, targetRevoked - order.creditsRevoked);
  const entitlement = order.userId
    ? await getHostEntitlement(ctx, order.userId)
    : null;
  let revoked = 0;

  if (entitlement && creditsToRevoke > 0) {
    if (order.productKind === "host_pass") {
      revoked = order.polarSubscriptionId
        ? await revokeSubscriptionPass(
            ctx,
            order,
            entitlement,
            creditsToRevoke,
            now,
          )
        : await revokeOneTimePass(
            ctx,
            order,
            entitlement,
            creditsToRevoke,
            isFullRefund,
            now,
          );
    } else {
      const result = await takeBackCredits(ctx, {
        userId: entitlement.userId,
        source: "prepaid",
        balance: Math.max(0, entitlement.creditBalance),
        newerCredits: 0,
        creditsToRevoke,
      });
      revoked = result.revoked;
      await ctx.db.patch(entitlement._id, {
        creditBalance: result.balance,
        plan:
          entitlement.plan === "credits" && result.balance === 0
            ? "free"
            : entitlement.plan,
        updatedAt: now,
      });
    }
  }

  await ctx.db.patch(order._id, {
    status: isFullRefund
      ? "refunded"
      : order.status === "unfulfilled"
        ? "unfulfilled"
        : "partially_refunded",
    refundedFraction,
    creditsRevoked: Math.max(order.creditsRevoked, targetRevoked),
    updatedAt: now,
  });
  log.info("order_refunded", {
    orderId: order.orderId,
    productKind: order.productKind,
    refundedFraction,
    creditsRevoked: revoked,
    creditsNotRecovered: creditsToRevoke - revoked,
  });
}

async function attachRefundToPassPeriod(
  ctx: MutationCtx,
  order: Doc<"polarOrders">,
  event: OrderRefundedEvent,
  now: number,
): Promise<Doc<"polarOrders">> {
  const { polarSubscriptionId } = event;
  if (
    order.status !== "unfulfilled" ||
    event.productKind !== "host_pass" ||
    polarSubscriptionId === undefined
  ) {
    return order;
  }

  const target = await resolveTargetUserAndEntitlement(ctx, event);
  const creditedPeriod = findPassPeriod(
    await listPassPeriods(ctx, polarSubscriptionId),
    order.orderId,
    event.periodEnd,
  );
  if (event.refundedFraction !== 1 && !(target && creditedPeriod)) {
    return order;
  }

  const { claim } = await claimPassPeriod(ctx, {
    polarSubscriptionId,
    orderId: order.orderId,
    periodEnd: event.periodEnd,
    now,
  });
  if (claim === "covered_by_other_order") {
    return order;
  }
  return await saveOrder(ctx, order, {
    orderId: order.orderId,
    userId: target?.userId,
    productKind: "host_pass",
    productId: event.productId,
    polarSubscriptionId,
    status: order.status,
    creditsGranted: HOST_PASS_PERIOD_IMAGE_CREDITS,
    creditsRevoked: order.creditsRevoked,
    updatedAt: now,
  });
}

async function refundOrder(
  ctx: MutationCtx,
  event: OrderRefundedEvent,
  now: number,
): Promise<WebhookOutcome> {
  if (event.refundedFraction === undefined) {
    log.error("refund_amount_unreadable", "Refund needs manual review", {
      orderId: event.orderId,
    });
    return "unfulfilled";
  }

  const knownOrder = await findOrder(ctx, event.orderId);
  const order = await attachRefundToPassPeriod(
    ctx,
    knownOrder ??
      (await saveOrder(ctx, null, {
        orderId: event.orderId,
        status: "unfulfilled",
        creditsGranted: 0,
        creditsRevoked: 0,
        updatedAt: now,
      })),
    event,
    now,
  );
  await applyRefund(ctx, order, event.refundedFraction, now);

  if (!knownOrder && order.creditsGranted === 0) {
    log.error("refund_for_unknown_order", "Refund saved for a later grant", {
      orderId: event.orderId,
    });
    return "unfulfilled";
  }
  return "processed";
}

async function resolveActivationCredits(
  ctx: MutationCtx,
  target: BillingTarget,
  event: SubscriptionActivationEvent,
  now: number,
): Promise<{
  passCreditBalance: number;
  passPeriodId?: Id<"hostPassPeriods">;
  oneTimePasses?: OneTimePass[];
}> {
  const existing = target.entitlement;
  const periods = await listPassPeriods(ctx, event.polarSubscriptionId);
  const isCreditedOutsideLedger =
    existing?.polarSubscriptionId === event.polarSubscriptionId &&
    existing.passCreditBalance !== undefined;

  if (periods.length === 0 && !isCreditedOutsideLedger) {
    await voidReservedPassCredits(ctx, target.userId);
    return {
      passCreditBalance: HOST_PASS_PERIOD_IMAGE_CREDITS,
      passPeriodId: await ctx.db.insert("hostPassPeriods", {
        polarSubscriptionId: event.polarSubscriptionId,
        periodEnd: event.expiresAt,
        createdAt: now,
      }),
      oneTimePasses: undefined,
    };
  }

  const holdsThisSubscription =
    periods.length === 0 ||
    periods.some((period) => period._id === existing?.passPeriodId);
  return {
    passCreditBalance: holdsThisSubscription
      ? (existing?.passCreditBalance ?? 0)
      : getPassCreditBalance(existing, now),
  };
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
          if (args.event.productKind === undefined) {
            log.error(
              "subscription_product_unmapped",
              "Active Polar subscription does not match the Host Pass product",
              {
                webhookId: args.webhookId,
                eventType: args.event.eventType,
                polarSubscriptionId: args.event.polarSubscriptionId,
                productId: args.event.productId,
              },
            );
            return await settleWebhook("unfulfilled");
          }
          if (args.event.productKind !== "host_pass") {
            return await settleWebhook("ignored");
          }

          await upsertEntitlement(ctx, existing, {
            userId: target.userId,
            plan: "host_pass",
            creditBalance: Math.max(0, existing?.creditBalance ?? 0),
            ...(await resolveActivationCredits(ctx, target, args.event, now)),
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
