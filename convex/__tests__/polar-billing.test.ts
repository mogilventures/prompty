import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import {
  createPolarCheckoutWithFetch,
  isPolarBillingConfigured,
  parsePolarCheckoutResponse,
  POLAR_PRODUCTION_CHECKOUTS_URL,
  POLAR_SANDBOX_CHECKOUTS_URL,
  type PolarEnv,
} from "../lib/polarCheckout";
import {
  HOST_PASS_PERIOD_IMAGE_CREDITS,
  parsePolarWebhookEvent,
  verifyPolarWebhookSignature,
} from "../lib/polarWebhook";
import { DEFAULT_DAILY_HOST_IMAGE_LIMIT, getUtcDayKey } from "../lib/quota";

const NOW_MS = Date.UTC(2026, 3, 20, 18, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);
const TEST_SECRET_RAW = "polar_whs_test_secret_key_for_prompty_billing";
const TEST_SECRET_WHSEC = `whsec_${globalThis.btoa("super-secret-polar-signing-key-32")}`;

const encoder = new TextEncoder();

async function signStandardWebhook(params: {
  secret: string;
  webhookId: string;
  webhookTimestamp: string;
  rawBody: string;
}): Promise<string> {
  let keyBytes: Uint8Array<ArrayBuffer>;
  if (params.secret.startsWith("whsec_")) {
    const binary = globalThis.atob(params.secret.slice("whsec_".length));
    keyBytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      keyBytes[i] = binary.charCodeAt(i);
    }
  } else {
    const encoded = encoder.encode(params.secret);
    keyBytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    keyBytes.set(encoded);
  }

  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signedContent = `${params.webhookId}.${params.webhookTimestamp}.${params.rawBody}`;
  const mac = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(signedContent),
    ),
  );
  let binary = "";
  for (let i = 0; i < mac.length; i++) {
    binary += String.fromCharCode(mac[i]);
  }
  return `v1,${globalThis.btoa(binary)}`;
}

const savedEnvKeys = [
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SERVER",
  "POLAR_PRODUCT_HOST_PASS_ID",
  "POLAR_PRODUCT_CREDITS_100_ID",
  "POLAR_PRODUCT_CREDITS_500_ID",
] as const;

function clearPolarProcessEnv() {
  for (const key of savedEnvKeys) {
    delete process.env[key];
  }
}

afterEach(() => {
  clearPolarProcessEnv();
});

describe("Polar Standard Webhooks HMAC-SHA256 verification", () => {
  it("verifies a valid whsec_<base64> signed webhook payload", async () => {
    const rawBody = JSON.stringify({
      type: "order.paid",
      data: { id: "ord_123" },
    });
    const webhookId = "msg_valid_whsec";
    const webhookTimestamp = String(NOW_SEC);
    const signature = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId,
      webhookTimestamp,
      rawBody,
    });

    const result = await verifyPolarWebhookSignature({
      rawBody,
      headers: new Headers({
        "webhook-id": webhookId,
        "webhook-timestamp": webhookTimestamp,
        "webhook-signature": signature,
      }),
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(result).toEqual({
      ok: true,
      webhookId,
      webhookTimestamp: NOW_SEC,
    });
  });

  it("verifies a valid raw / polar_whs_ secret payload", async () => {
    const rawBody = JSON.stringify({
      type: "subscription.active",
      data: { id: "sub_123" },
    });
    const webhookId = "msg_valid_raw";
    const webhookTimestamp = String(NOW_SEC);
    const signature = await signStandardWebhook({
      secret: TEST_SECRET_RAW,
      webhookId,
      webhookTimestamp,
      rawBody,
    });

    const result = await verifyPolarWebhookSignature({
      rawBody,
      headers: {
        "Webhook-Id": webhookId,
        "Webhook-Timestamp": webhookTimestamp,
        "Webhook-Signature": signature,
      },
      secret: TEST_SECRET_RAW,
      nowMs: NOW_MS,
    });

    expect(result).toEqual({
      ok: true,
      webhookId,
      webhookTimestamp: NOW_SEC,
    });
  });

  it("verifies when multiple space-separated signatures include a matching v1 signature", async () => {
    const rawBody = JSON.stringify({
      type: "order.paid",
      data: { id: "ord_multi" },
    });
    const webhookId = "msg_multi_sig";
    const webhookTimestamp = String(NOW_SEC);
    const validSignature = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId,
      webhookTimestamp,
      rawBody,
    });
    const staleKeySignature = await signStandardWebhook({
      secret: "whsec_b2xkLWtleS1mb3Itcm90YXRpb24=",
      webhookId,
      webhookTimestamp,
      rawBody,
    });

    const result = await verifyPolarWebhookSignature({
      rawBody,
      headers: {
        "webhook-id": webhookId,
        "webhook-timestamp": webhookTimestamp,
        "webhook-signature": `${staleKeySignature} v2,ignored ${validSignature}`,
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(result).toEqual({
      ok: true,
      webhookId,
      webhookTimestamp: NOW_SEC,
    });
  });

  it("rejects an invalid signature", async () => {
    const rawBody = JSON.stringify({ type: "order.paid", data: { id: "ord_1" } });
    const webhookTimestamp = String(NOW_SEC);
    const badSignature = await signStandardWebhook({
      secret: "whsec_d3Jvbmctc2VjcmV0LWtleQ==",
      webhookId: "msg_bad_sig",
      webhookTimestamp,
      rawBody,
    });

    const result = await verifyPolarWebhookSignature({
      rawBody,
      headers: {
        "webhook-id": "msg_bad_sig",
        "webhook-timestamp": webhookTimestamp,
        "webhook-signature": badSignature,
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("invalid_signature");
    }
  });

  it("rejects a tampered body signed with the valid secret", async () => {
    const originalBody = JSON.stringify({
      type: "order.paid",
      data: { id: "ord_1", metadata: { productKind: "credits_100" } },
    });
    const tamperedBody = JSON.stringify({
      type: "order.paid",
      data: { id: "ord_1", metadata: { productKind: "credits_500" } },
    });
    const webhookId = "msg_tampered";
    const webhookTimestamp = String(NOW_SEC);
    const signature = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId,
      webhookTimestamp,
      rawBody: originalBody,
    });

    const result = await verifyPolarWebhookSignature({
      rawBody: tamperedBody,
      headers: {
        "webhook-id": webhookId,
        "webhook-timestamp": webhookTimestamp,
        "webhook-signature": signature,
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("invalid_signature");
    }
  });

  it("rejects timestamps older or newer than the 5-minute replay window", async () => {
    const rawBody = JSON.stringify({ type: "order.paid", data: { id: "ord_old" } });
    const staleTimestamp = String(NOW_SEC - 301);
    const staleSig = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId: "msg_stale",
      webhookTimestamp: staleTimestamp,
      rawBody,
    });

    const staleResult = await verifyPolarWebhookSignature({
      rawBody,
      headers: {
        "webhook-id": "msg_stale",
        "webhook-timestamp": staleTimestamp,
        "webhook-signature": staleSig,
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(staleResult.ok).toBe(false);
    if (!staleResult.ok) {
      expect(staleResult.reason).toBe("timestamp_out_of_range");
    }

    const futureTimestamp = String(NOW_SEC + 301);
    const futureSig = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId: "msg_future",
      webhookTimestamp: futureTimestamp,
      rawBody,
    });

    const futureResult = await verifyPolarWebhookSignature({
      rawBody,
      headers: {
        "webhook-id": "msg_future",
        "webhook-timestamp": futureTimestamp,
        "webhook-signature": futureSig,
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });

    expect(futureResult.ok).toBe(false);
    if (!futureResult.ok) {
      expect(futureResult.reason).toBe("timestamp_out_of_range");
    }
  });

  it("rejects missing headers and non-numeric timestamps", async () => {
    const missing = await verifyPolarWebhookSignature({
      rawBody: "{}",
      headers: { "webhook-id": "msg_only_id" },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.reason).toBe("missing_headers");
    }

    const invalidTs = await verifyPolarWebhookSignature({
      rawBody: "{}",
      headers: {
        "webhook-id": "msg_bad_ts",
        "webhook-timestamp": "not-a-number",
        "webhook-signature": "v1,AAAA",
      },
      secret: TEST_SECRET_WHSEC,
      nowMs: NOW_MS,
    });
    expect(invalidTs.ok).toBe(false);
    if (!invalidTs.ok) {
      expect(invalidTs.reason).toBe("invalid_timestamp");
    }
  });
});

describe("Polar webhook payload parsing", () => {
  it("parses order.paid with product_id fallback when metadata omits productKind", () => {
    const parsed = parsePolarWebhookEvent(
      JSON.stringify({
        type: "order.paid",
        data: {
          id: "ord_fallback",
          customer_id: "cus_1",
          product_id: "prod_500",
          metadata: { userId: "user_abc" },
        },
      }),
      { credits500ProductId: "prod_500" },
    );

    expect(parsed).toEqual({
      ok: true,
      event: {
        kind: "order.paid",
        eventType: "order.paid",
        orderId: "ord_fallback",
        userId: "user_abc",
        productKind: "credits_500",
        productId: "prod_500",
        polarCustomerId: "cus_1",
        polarSubscriptionId: undefined,
      },
    });
  });

  it("parses subscription.active ISO current_period_end into epoch ms", () => {
    const endIso = "2026-05-20T18:00:00.000Z";
    const parsed = parsePolarWebhookEvent(
      JSON.stringify({
        type: "subscription.active",
        data: {
          id: "sub_pass_1",
          status: "active",
          customer_id: "cus_pass_1",
          product_id: "prod_pass",
          current_period_end: endIso,
          metadata: { userId: "user_pass", productKind: "host_pass" },
        },
      }),
      { hostPassProductId: "prod_pass" },
    );

    expect(parsed).toEqual({
      ok: true,
      event: {
        kind: "subscription.active",
        eventType: "subscription.active",
        polarSubscriptionId: "sub_pass_1",
        status: "active",
        userId: "user_pass",
        productKind: "host_pass",
        productId: "prod_pass",
        polarCustomerId: "cus_pass_1",
        expiresAt: Date.parse(endIso),
      },
    });
  });

  it("classifies unsupported Polar events as ignored and rejects malformed JSON", () => {
    const ignored = parsePolarWebhookEvent(
      JSON.stringify({ type: "checkout.created", data: { id: "chk_1" } }),
    );
    expect(ignored).toEqual({
      ok: true,
      event: { kind: "ignored", eventType: "checkout.created" },
    });

    const invalidJson = parsePolarWebhookEvent("{not-json");
    expect(invalidJson.ok).toBe(false);
    if (!invalidJson.ok) {
      expect(invalidJson.reason).toBe("invalid_json");
    }
  });
});

describe("Polar webhook fulfillment and host entitlement Convex integration", () => {
  it("tops up credit packs idempotently and preserves an active Host Pass", async () => {
    const t = convexTest(schema);
    const userId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        email: "host@example.com",
        name: "Host",
        isAnonymous: false,
      });
    });

    const first = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_credits_100",
        event: {
          kind: "order.paid",
          eventType: "order.paid",
          orderId: "ord_100",
          userId,
          productKind: "credits_100",
          polarCustomerId: "cus_host_1",
        },
        now: NOW_MS,
      },
    );
    expect(first).toEqual({ duplicate: false, status: "processed" });

    const duplicate = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_credits_100",
        event: {
          kind: "order.paid",
          eventType: "order.paid",
          orderId: "ord_100",
          userId,
          productKind: "credits_100",
          polarCustomerId: "cus_host_1",
        },
        now: NOW_MS + 1000,
      },
    );
    expect(duplicate).toEqual({ duplicate: true, status: "processed" });

    let entitlement = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique(),
    );
    expect(entitlement?.plan).toBe("credits");
    expect(entitlement?.creditBalance).toBe(300);
    expect(entitlement?.dailyImageLimit).toBeUndefined();

    const expiresAt = NOW_MS + 30 * 24 * 60 * 60 * 1000;
    const activated = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_sub_active",
        event: {
          kind: "subscription.active",
          eventType: "subscription.active",
          polarSubscriptionId: "sub_host_1",
          status: "active",
          userId,
          productKind: "host_pass",
          polarCustomerId: "cus_host_1",
          expiresAt,
        },
        now: NOW_MS + 2000,
      },
    );
    expect(activated).toEqual({ duplicate: false, status: "processed" });

    const topUp = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_credits_500",
        event: {
          kind: "order.paid",
          eventType: "order.paid",
          orderId: "ord_500",
          userId,
          productKind: "credits_500",
          polarCustomerId: "cus_host_1",
        },
        now: NOW_MS + 3000,
      },
    );
    expect(topUp).toEqual({ duplicate: false, status: "processed" });

    entitlement = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique(),
    );
    expect(entitlement?.plan).toBe("host_pass");
    expect(entitlement?.passCreditBalance).toBe(HOST_PASS_PERIOD_IMAGE_CREDITS);
    expect(entitlement?.creditBalance).toBe(800);
    expect(entitlement?.expiresAt).toBe(expiresAt);
    expect(entitlement?.polarSubscriptionId).toBe("sub_host_1");
  });

  it("keeps Host Pass active on subscription.canceled until expiresAt, downgrades on matching subscription.revoked, and ignores mismatched/stale subscription events", async () => {
    const t = convexTest(schema);
    const { hostWithCredits, hostWithoutCredits } = await t.run(async (ctx) => {
      const u1 = await ctx.db.insert("users", {
        email: "with-credits@example.com",
        isAnonymous: false,
      });
      const u2 = await ctx.db.insert("users", {
        email: "no-credits@example.com",
        isAnonymous: false,
      });
      await ctx.db.insert("hostEntitlements", {
        userId: u1,
        plan: "host_pass",
        dailyImageLimit: 250,
        creditBalance: 45,
        polarCustomerId: "cus_u1",
        polarSubscriptionId: "sub_u1",
        expiresAt: NOW_MS + 86_400_000,
        lastSubscriptionEventAt: NOW_MS,
        updatedAt: NOW_MS,
      });
      await ctx.db.insert("hostEntitlements", {
        userId: u2,
        plan: "host_pass",
        dailyImageLimit: 250,
        creditBalance: 0,
        polarCustomerId: "cus_u2",
        polarSubscriptionId: "sub_u2",
        expiresAt: NOW_MS + 86_400_000,
        lastSubscriptionEventAt: NOW_MS,
        updatedAt: NOW_MS,
      });
      return { hostWithCredits: u1, hostWithoutCredits: u2 };
    });

    const updatedExpiry = NOW_MS + 172_800_000;
    await t.mutation(internal.billingMutations.applyPolarWebhookEvent, {
      webhookId: "wh_cancel_u1",
      webhookTimestampMs: NOW_MS + 10_000,
      event: {
        kind: "subscription.canceled",
        eventType: "subscription.canceled",
        polarSubscriptionId: "sub_u1",
        status: "canceled",
        expiresAt: updatedExpiry,
      },
      now: NOW_MS + 10_000,
    });

    const ent1AfterCancel = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", hostWithCredits))
        .unique(),
    );
    expect(ent1AfterCancel?.plan).toBe("host_pass");
    expect(ent1AfterCancel?.expiresAt).toBe(updatedExpiry);

    const mismatchedRevoke = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_revoke_old_sub_u2",
        webhookTimestampMs: NOW_MS + 15_000,
        event: {
          kind: "subscription.revoked",
          eventType: "subscription.revoked",
          polarSubscriptionId: "sub_u2_old",
          status: "revoked",
          polarCustomerId: "cus_u2",
        },
        now: NOW_MS + 15_000,
      },
    );
    expect(mismatchedRevoke.status).toBe("ignored");

    await t.mutation(internal.billingMutations.applyPolarWebhookEvent, {
      webhookId: "wh_revoke_u1",
      webhookTimestampMs: NOW_MS + 20_000,
      event: {
        kind: "subscription.revoked",
        eventType: "subscription.revoked",
        polarSubscriptionId: "sub_u1",
        status: "revoked",
      },
      now: NOW_MS + 20_000,
    });

    await t.mutation(internal.billingMutations.applyPolarWebhookEvent, {
      webhookId: "wh_revoke_u2",
      webhookTimestampMs: NOW_MS + 20_000,
      event: {
        kind: "subscription.revoked",
        eventType: "subscription.revoked",
        polarSubscriptionId: "sub_u2",
        status: "revoked",
        polarCustomerId: "cus_u2",
      },
      now: NOW_MS + 20_000,
    });

    const staleResurrect = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_stale_active_u2",
        webhookTimestampMs: NOW_MS + 5_000,
        event: {
          kind: "subscription.updated",
          eventType: "subscription.updated",
          polarSubscriptionId: "sub_u2",
          status: "active",
          polarCustomerId: "cus_u2",
          expiresAt: NOW_MS + 86_400_000,
          eventTimestampMs: NOW_MS + 5_000,
        },
        now: NOW_MS + 25_000,
      },
    );
    expect(staleResurrect.status).toBe("ignored");

    const [ent1, ent2] = await t.run(async (ctx) => [
      await ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", hostWithCredits))
        .unique(),
      await ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", hostWithoutCredits))
        .unique(),
    ]);

    expect(ent1?.plan).toBe("credits");
    expect(ent1?.dailyImageLimit).toBeUndefined();
    expect(ent1?.passCreditBalance).toBeUndefined();
    expect(ent1?.creditBalance).toBe(45);
    expect(ent1?.expiresAt).toBeUndefined();

    expect(ent2?.plan).toBe("free");
    expect(ent2?.dailyImageLimit).toBeUndefined();
    expect(ent2?.creditBalance).toBe(0);
    expect(ent2?.expiresAt).toBeUndefined();
  });

  it("returns null for unauthenticated getMyEntitlement and accurate daily usage for authenticated hosts", async () => {
    const t = convexTest(schema);

    const unauth = await t.query(api.billingMutations.getMyEntitlement, {});
    expect(unauth).toBeNull();

    const { userId } = await t.run(async (ctx) => {
      const uId = await ctx.db.insert("users", {
        email: "player@example.com",
        name: "Player One",
        isAnonymous: false,
      });
      const rId = await ctx.db.insert("rooms", {
        code: "BILL01",
        name: "Billing Test Room",
        hostId: uId,
        status: "playing",
        settings: {
          maxPlayers: 8,
          roundsPerGame: 3,
          timePerRound: 60,
          isPrivate: false,
          allowLateJoin: true,
        },
        createdAt: Date.now(),
      });
      const cardId = await ctx.db.insert("questionCards", {
        text: "Draw a wizard",
        isActive: true,
      });
      const rndId = await ctx.db.insert("rounds", {
        roomId: rId,
        roundNumber: 1,
        questionCardId: cardId,
        status: "generating",
        startedAt: Date.now(),
      });

      const todayKey = getUtcDayKey(Date.now());
      await ctx.db.insert("generationLedger", {
        dayKey: todayKey,
        hostUserId: uId,
        roomId: rId,
        roundId: rndId,
        provider: "fal",
        model: "fal/flux-schnell",
        estimatedCostUsd: 0.003,
        cacheHit: false,
        status: "succeeded",
        createdAt: Date.now(),
      });
      await ctx.db.insert("generationLedger", {
        dayKey: todayKey,
        hostUserId: uId,
        roomId: rId,
        roundId: rndId,
        provider: "google",
        model: "google/gemini-2.5-flash-image",
        estimatedCostUsd: 0.039,
        cacheHit: false,
        status: "succeeded",
        createdAt: Date.now(),
      });
      await ctx.db.insert("generationLedger", {
        dayKey: todayKey,
        hostUserId: uId,
        roomId: rId,
        roundId: rndId,
        provider: "fal",
        model: "fal/flux-schnell",
        estimatedCostUsd: 0,
        cacheHit: true,
        status: "succeeded",
        createdAt: Date.now(),
      });
      await ctx.db.insert("generationLedger", {
        dayKey: todayKey,
        hostUserId: uId,
        roomId: rId,
        roundId: rndId,
        provider: "google",
        model: "google/gemini-2.5-flash-image",
        estimatedCostUsd: 0,
        cacheHit: false,
        status: "failed",
        createdAt: Date.now(),
      });

      return { userId: uId };
    });

    const authed = t.withIdentity({ subject: `${userId}|session_1` });
    const freeView = await authed.query(api.billingMutations.getMyEntitlement, {});

    expect(freeView).toEqual({
      plan: "free",
      dailyImageLimit: DEFAULT_DAILY_HOST_IMAGE_LIMIT,
      dailyImagesUsed: 2,
      dailyImagesRemaining: DEFAULT_DAILY_HOST_IMAGE_LIMIT - 2,
      creditBalance: 0,
      passCreditBalance: 0,
      expiresAt: null,
      isBillingConfigured: false,
      isAnonymous: false,
    });

    process.env.POLAR_ACCESS_TOKEN = "polar_oat_test";
    process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET_WHSEC;
    process.env.POLAR_PRODUCT_HOST_PASS_ID = "prod_host_pass";

    const futureExpiry = Date.now() + 7 * 24 * 60 * 60 * 1000;
    await t.mutation(internal.billingMutations.applyPolarWebhookEvent, {
      webhookId: "wh_upgrade_live",
      event: {
        kind: "subscription.active",
        eventType: "subscription.active",
        polarSubscriptionId: "sub_live_1",
        status: "active",
        userId,
        productKind: "host_pass",
        polarCustomerId: "cus_live_1",
        expiresAt: futureExpiry,
      },
    });

    const hostPassView = await authed.query(
      api.billingMutations.getMyEntitlement,
      {},
    );
    expect(hostPassView).toEqual({
      plan: "host_pass",
      dailyImageLimit: DEFAULT_DAILY_HOST_IMAGE_LIMIT,
      dailyImagesUsed: 2,
      dailyImagesRemaining: DEFAULT_DAILY_HOST_IMAGE_LIMIT - 2,
      creditBalance: 0,
      passCreditBalance: HOST_PASS_PERIOD_IMAGE_CREDITS,
      expiresAt: futureExpiry,
      isBillingConfigured: true,
      isAnonymous: false,
    });
  });

  it("enforces fail-closed 503, 401 signature rejection, and 200 idempotent fulfillment on POST /webhooks/polar", async () => {
    const t = convexTest(schema);
    const userId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        email: "webhook-http@example.com",
        isAnonymous: false,
      });
    });

    const body = JSON.stringify({
      type: "order.paid",
      data: {
        id: "ord_http_1",
        customer_id: "cus_http_1",
        metadata: { userId, productKind: "credits_100" },
      },
    });

    const unconfiguredRes = await t.fetch("/webhooks/polar", {
      method: "POST",
      body,
    });
    expect(unconfiguredRes.status).toBe(503);

    process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET_WHSEC;
    const nowSec = String(Math.floor(Date.now() / 1000));
    const badSigRes = await t.fetch("/webhooks/polar", {
      method: "POST",
      headers: {
        "webhook-id": "wh_http_1",
        "webhook-timestamp": nowSec,
        "webhook-signature": "v1,aW52YWxpZA==",
      },
      body,
    });
    expect(badSigRes.status).toBe(401);

    const validSig = await signStandardWebhook({
      secret: TEST_SECRET_WHSEC,
      webhookId: "wh_http_1",
      webhookTimestamp: nowSec,
      rawBody: body,
    });
    const okRes = await t.fetch("/webhooks/polar", {
      method: "POST",
      headers: {
        "webhook-id": "wh_http_1",
        "webhook-timestamp": nowSec,
        "webhook-signature": validSig,
      },
      body,
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      received: true,
      duplicate: false,
      status: "processed",
    });

    const replayRes = await t.fetch("/webhooks/polar", {
      method: "POST",
      headers: {
        "webhook-id": "wh_http_1",
        "webhook-timestamp": nowSec,
        "webhook-signature": validSig,
      },
      body,
    });
    expect(replayRes.status).toBe(200);
    expect(await replayRes.json()).toEqual({
      received: true,
      duplicate: true,
      status: "processed",
    });

    const ent = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique(),
    );
    expect(ent?.creditBalance).toBe(300);
  });

  it("answers 202 for a paid order nobody can be matched to and fulfils it on redelivery", async () => {
    process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET_WHSEC;
    const t = convexTest(schema);
    const body = JSON.stringify({
      type: "order.paid",
      data: {
        id: "ord_unmatched",
        customer: { email: "late@example.com" },
        metadata: { productKind: "credits_100" },
      },
    });
    const deliver = async () => {
      const webhookTimestamp = String(Math.floor(Date.now() / 1000));
      return await t.fetch("/webhooks/polar", {
        method: "POST",
        headers: {
          "webhook-id": "wh_unmatched",
          "webhook-timestamp": webhookTimestamp,
          "webhook-signature": await signStandardWebhook({
            secret: TEST_SECRET_WHSEC,
            webhookId: "wh_unmatched",
            webhookTimestamp,
            rawBody: body,
          }),
        },
        body,
      });
    };

    const unmatched = await deliver();
    expect(unmatched.status).toBe(202);
    expect(await unmatched.json()).toMatchObject({ status: "unfulfilled" });
    expect(
      await t.run((ctx) => ctx.db.query("polarOrders").unique()),
    ).toMatchObject({ orderId: "ord_unmatched", status: "unfulfilled" });

    await t.run((ctx) =>
      ctx.db.insert("users", { email: "late@example.com", isAnonymous: false }),
    );
    expect((await deliver()).status).toBe(200);
    expect(
      await t.run((ctx) => ctx.db.query("hostEntitlements").unique()),
    ).toMatchObject({ plan: "credits", creditBalance: 300 });
    expect(
      await t.run((ctx) => ctx.db.query("polarOrders").unique()),
    ).toMatchObject({ status: "fulfilled", creditsGranted: 300 });
  });

  it("rejects unauthenticated and anonymous users cleanly in createCheckoutSession", async () => {
    const t = convexTest(schema);
    const anonUserId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        name: "Guest Player",
        isAnonymous: true,
      });
    });

    const unauthRes = await t.action(api.billing.createCheckoutSession, {
      productKind: "host_pass",
    });
    expect(unauthRes).toEqual({
      ok: false,
      error: "Sign in with email to purchase a Host Pass or credits.",
    });

    const anonAuthed = t.withIdentity({ subject: `${anonUserId}|anon_sess` });
    const anonRes = await anonAuthed.action(api.billing.createCheckoutSession, {
      productKind: "credits_100",
    });
    expect(anonRes).toEqual({
      ok: false,
      error: "Sign in with email to purchase a Host Pass or credits.",
    });
  });

  it("activates Host Pass on subscription.updated trialing and ignores past_due without upgrading", async () => {
    const t = convexTest(schema);
    const userId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        email: "trial@example.com",
        isAnonymous: false,
      });
    });

    const pastDue = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_past_due",
        event: {
          kind: "subscription.updated",
          eventType: "subscription.updated",
          polarSubscriptionId: "sub_trial_1",
          status: "past_due",
          userId,
          polarCustomerId: "cus_trial_1",
        },
        now: NOW_MS,
      },
    );
    expect(pastDue).toEqual({ duplicate: false, status: "ignored" });

    const beforeTrial = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique(),
    );
    expect(beforeTrial).toBeNull();

    const trialEnds = NOW_MS + 14 * 24 * 60 * 60 * 1000;
    const trialing = await t.mutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: "wh_trialing",
        event: {
          kind: "subscription.updated",
          eventType: "subscription.updated",
          polarSubscriptionId: "sub_trial_1",
          status: "trialing",
          userId,
          productKind: "host_pass",
          polarCustomerId: "cus_trial_1",
          expiresAt: trialEnds,
        },
        now: NOW_MS + 1000,
      },
    );
    expect(trialing).toEqual({ duplicate: false, status: "processed" });

    const afterTrial = await t.run(async (ctx) =>
      ctx.db
        .query("hostEntitlements")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique(),
    );
    expect(afterTrial?.plan).toBe("host_pass");
    expect(afterTrial?.passCreditBalance).toBe(HOST_PASS_PERIOD_IMAGE_CREDITS);
    expect(afterTrial?.expiresAt).toBe(trialEnds);
  });
});

describe("Polar order lifecycle", () => {
  type WebhookEvent = FunctionArgs<
    typeof internal.billingMutations.applyPolarWebhookEvent
  >["event"];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const PERIOD_1 = NOW_MS + 30 * DAY_MS;
  const PERIOD_2 = NOW_MS + 60 * DAY_MS;
  const PERIOD_3 = NOW_MS + 90 * DAY_MS;

  async function setup() {
    const t = convexTest(schema);
    const userId = await t.run((ctx) =>
      ctx.db.insert("users", { email: "buyer@example.com", isAnonymous: false }),
    );
    let delivery = 0;
    return {
      t,
      userId,
      apply: (event: WebhookEvent, now = NOW_MS) =>
        t.mutation(internal.billingMutations.applyPolarWebhookEvent, {
          webhookId: `wh_${++delivery}`,
          event,
          now,
        }),
      entitlement: () =>
        t.run((ctx) => ctx.db.query("hostEntitlements").unique()),
      spend: (patch: { creditBalance?: number; passCreditBalance?: number }) =>
        t.run(async (ctx) => {
          const row = await ctx.db.query("hostEntitlements").unique();
          if (!row) throw new Error("missing entitlement");
          await ctx.db.patch(row._id, patch);
        }),
      reserve: async (count: number) => {
        const target = await t.run(async (ctx) => {
          const roomId = await ctx.db.insert("rooms", {
            code: "REFUND",
            name: "Refund Room",
            hostId: userId,
            status: "playing",
            settings: {
              maxPlayers: 8,
              roundsPerGame: 3,
              timePerRound: 60,
              isPrivate: false,
              allowLateJoin: true,
            },
            createdAt: NOW_MS,
          });
          const playerId = await ctx.db.insert("players", {
            roomId,
            userId,
            status: "connected",
            isHost: true,
            score: 0,
            joinedAt: NOW_MS,
            lastSeenAt: NOW_MS,
          });
          const questionCardId = await ctx.db.insert("questionCards", {
            text: "Draw a wizard",
            isActive: true,
          });
          const roundId = await ctx.db.insert("rounds", {
            roomId,
            roundNumber: 1,
            questionCardId,
            status: "generating",
            startedAt: NOW_MS,
          });
          const promptIds: Id<"prompts">[] = [];
          for (let i = 0; i < count; i++) {
            promptIds.push(
              await ctx.db.insert("prompts", {
                roundId,
                playerId,
                text: `Prompt ${i}`,
                submittedAt: NOW_MS,
              }),
            );
          }
          return { roomId, roundId, promptIds };
        });
        const reservations = await t.mutation(
          internal.game.reserveGenerationSlots,
          {
            ...target,
            dayKey: getUtcDayKey(NOW_MS),
            hostUserId: userId,
            provider: "fal",
            model: "fal/flux-schnell",
            dailyGlobalImageLimit: 1000,
            dailyPaidGlobalImageLimit: 5000,
            dailyHostImageLimit: 0,
            now: NOW_MS,
          },
        );
        return async () => {
          for (const { ledgerId, usesCredit } of reservations) {
            await t.mutation(internal.game.finalizeGenerationReservation, {
              ledgerId,
              status: "failed",
              provider: "fal",
              model: "fal/flux-schnell",
              estimatedCostUsd: 0,
              refundCredit: usesCredit,
            });
          }
        };
      },
    };
  }

  const paid = (
    orderId: string,
    productKind: "host_pass" | "credits_100" | undefined,
    userId?: string,
    polarSubscriptionId?: string,
    periodEnd?: number,
  ): WebhookEvent => ({
    kind: "order.paid",
    eventType: "order.paid",
    orderId,
    productKind,
    userId,
    polarSubscriptionId,
    periodEnd,
    amountCents: 499,
  });
  const refunded = (
    orderId: string,
    refundedFraction?: number,
    subscription: {
      userId?: string;
      productKind?: "host_pass";
      polarSubscriptionId?: string;
      periodEnd?: number;
    } = {},
  ): WebhookEvent => ({
    kind: "order.refunded",
    eventType: "order.refunded",
    orderId,
    refundedFraction,
    ...subscription,
  });
  const active = (
    userId: string,
    overrides: Partial<Extract<WebhookEvent, { kind: "subscription.active" }>> = {},
  ): WebhookEvent => ({
    kind: "subscription.active",
    eventType: "subscription.active",
    polarSubscriptionId: "sub_1",
    status: "active",
    userId,
    productKind: "host_pass",
    expiresAt: PERIOD_1,
    ...overrides,
  });

  it("parses full, partial and unreadable refunds", () => {
    const fractionOf = (data: Record<string, unknown>) => {
      const parsed = parsePolarWebhookEvent(
        JSON.stringify({ type: "order.refunded", data: { id: "o", ...data } }),
      );
      if (!parsed.ok || parsed.event.kind !== "order.refunded") {
        throw new Error("expected a refund");
      }
      return parsed.event.refundedFraction;
    };

    expect(fractionOf({ status: "refunded" })).toBe(1);
    expect(
      fractionOf({
        status: "partially_refunded",
        refunded_amount: 250,
        net_amount: 500,
      }),
    ).toBe(0.5);
    expect(fractionOf({ status: "partially_refunded" })).toBeUndefined();
  });

  it("grants an order once even when Polar sends it under two webhook ids", async () => {
    const { t, userId, apply, entitlement } = await setup();
    await apply(paid("ord_1", "credits_100", userId));
    const second = await apply(paid("ord_1", "credits_100", userId));

    expect(second.status).toBe("ignored");
    expect((await entitlement())?.creditBalance).toBe(300);
    const purchases = await t.run((ctx) =>
      ctx.db
        .query("events")
        .withIndex("by_name_and_createdAt", (q) => q.eq("name", "purchase"))
        .collect(),
    );
    expect(purchases).toHaveLength(1);
    expect(purchases[0].props).toMatchObject({
      productKind: "credits_100",
      amountCents: 499,
    });
  });

  it("revokes only what is left on refund and never goes below zero", async () => {
    const { userId, apply, entitlement, spend } = await setup();
    await apply(paid("ord_1", "credits_100", userId));
    await apply(refunded("ord_1", 0.5));
    expect((await entitlement())?.creditBalance).toBe(150);

    await spend({ creditBalance: 40 });
    await apply(refunded("ord_1", 1));
    await apply(refunded("ord_1", 1));
    expect(await entitlement()).toMatchObject({
      creditBalance: 0,
      plan: "free",
    });
  });

  it("does not grant an order whose full refund arrived first", async () => {
    const { userId, apply, entitlement } = await setup();
    expect((await apply(refunded("ord_early", 1))).status).toBe("unfulfilled");
    expect(
      (await apply(paid("ord_early", "credits_100", userId))).status,
    ).toBe("ignored");
    expect(await entitlement()).toBeNull();
  });

  it("flags a refund it cannot size instead of guessing", async () => {
    const { userId, apply, entitlement } = await setup();
    await apply(paid("ord_1", "credits_100", userId));
    expect((await apply(refunded("ord_1"))).status).toBe("unfulfilled");
    expect((await entitlement())?.creditBalance).toBe(300);
  });

  it("turns a one-time host_pass order into a 30-day pass and removes it on refund", async () => {
    const { userId, apply, entitlement } = await setup();
    await apply(paid("ord_pass", "host_pass", userId));
    expect(await entitlement()).toMatchObject({
      plan: "host_pass",
      passCreditBalance: HOST_PASS_PERIOD_IMAGE_CREDITS,
      expiresAt: NOW_MS + 30 * DAY_MS,
    });

    await apply(refunded("ord_pass", 1), NOW_MS + DAY_MS);
    const after = await entitlement();
    expect(after?.plan).toBe("free");
    expect(after?.expiresAt).toBeUndefined();
    expect(after?.passCreditBalance).toBeUndefined();
  });

  it("refills the pass allowance on a paid renewal, not on subscription.updated", async () => {
    const { userId, apply, entitlement, spend } = await setup();
    const updated: WebhookEvent = {
      kind: "subscription.updated",
      eventType: "subscription.updated",
      polarSubscriptionId: "sub_1",
      status: "active",
      userId,
      productKind: "host_pass",
      expiresAt: NOW_MS + 30 * DAY_MS,
    };
    await apply(paid("ord_p1", "host_pass", userId, "sub_1"));
    await apply(updated);
    await spend({ passCreditBalance: 3 });

    await apply({ ...updated, expiresAt: NOW_MS + 60 * DAY_MS }, NOW_MS + 1);
    expect((await entitlement())?.passCreditBalance).toBe(3);

    await apply(paid("ord_p2", "host_pass", userId, "sub_1"), NOW_MS + 2);
    expect((await entitlement())?.passCreditBalance).toBe(700);

    await apply(refunded("ord_p1", 1), NOW_MS + 3);
    expect((await entitlement())?.passCreditBalance).toBe(700);
    await apply(refunded("ord_p2", 1), NOW_MS + 4);
    expect((await entitlement())?.passCreditBalance).toBe(0);
  });

  it("records an order for an unknown product as unfulfilled", async () => {
    const { t, userId, apply, entitlement } = await setup();
    expect((await apply(paid("ord_x", undefined, userId))).status).toBe(
      "unfulfilled",
    );
    expect(await entitlement()).toBeNull();
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("polarOrders")
          .withIndex("by_status", (q) => q.eq("status", "unfulfilled"))
          .collect(),
      ),
    ).toHaveLength(1);
  });

  describe("Host Pass credits per paid period", () => {
    it.each([
      ["with period data", PERIOD_1],
      ["without period data", undefined],
    ])(
      "keeps spent credits spent when order.paid follows activation %s",
      async (_label, periodEnd) => {
        const { userId, apply, entitlement, spend } = await setup();
        await apply(active(userId));
        await spend({ passCreditBalance: 669 });

        await apply(
          paid("ord_p1", "host_pass", userId, "sub_1", periodEnd),
          NOW_MS + 1,
        );
        await apply(active(userId), NOW_MS + 2);

        expect((await entitlement())?.passCreditBalance).toBe(669);
      },
    );

    it("grants 700 again only when the next period is paid", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
      await spend({ passCreditBalance: 5 });

      await apply(active(userId, { expiresAt: PERIOD_2 }), NOW_MS + 1);
      expect((await entitlement())?.passCreditBalance).toBe(5);
      await apply(
        paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2),
        NOW_MS + 2,
      );
      expect((await entitlement())?.passCreditBalance).toBe(700);
    });

    it("does not refill or claw back for a second order in a credited period", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
      await apply(active(userId));
      await spend({ passCreditBalance: 100 });

      await apply(paid("ord_proration", "host_pass", userId, "sub_1", PERIOD_1));
      expect((await entitlement())?.passCreditBalance).toBe(100);
      await apply(refunded("ord_proration", 1));
      expect((await entitlement())?.passCreditBalance).toBe(100);
    });

    it("restores the unspent balance, not a fresh one, when a lapsed subscription recovers", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await spend({ passCreditBalance: 12 });
      await apply(
        {
          kind: "subscription.updated",
          eventType: "subscription.updated",
          polarSubscriptionId: "sub_1",
          status: "unpaid",
          userId,
        },
        NOW_MS + 1,
      );
      expect((await entitlement())?.plan).toBe("free");

      await apply(active(userId), NOW_MS + 2);
      expect(await entitlement()).toMatchObject({
        plan: "host_pass",
        passCreditBalance: 12,
      });
    });

    it("ignores a late order from an already credited older subscription", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await apply(
        active(userId, { polarSubscriptionId: "sub_2", expiresAt: PERIOD_2 }),
        NOW_MS + 1,
      );
      await spend({ passCreditBalance: 200 });

      await apply(paid("ord_old", "host_pass", userId, "sub_1", PERIOD_1));
      await apply(paid("ord_new", "host_pass", userId, "sub_2", PERIOD_2));
      expect((await entitlement())?.passCreditBalance).toBe(200);
    });

    it("refills a pre-ledger subscriber when their renewal is paid", async () => {
      const { t, userId, apply, entitlement } = await setup();
      await t.run((ctx) =>
        ctx.db.insert("hostEntitlements", {
          userId,
          plan: "host_pass",
          creditBalance: 0,
          passCreditBalance: 90,
          polarSubscriptionId: "sub_1",
          expiresAt: PERIOD_1,
          updatedAt: NOW_MS,
        }),
      );

      await apply(active(userId, { expiresAt: PERIOD_2 }));
      expect((await entitlement())?.passCreditBalance).toBe(90);
      await apply(paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2));
      expect((await entitlement())?.passCreditBalance).toBe(700);
    });

    it.each([
      ["while its period is still open", NOW_MS + 3],
      ["after its period has ended", PERIOD_2 + DAY_MS],
    ])(
      "ignores an older renewal delivered after a newer one %s",
      async (_label, deliveredAt) => {
        const { t, userId, apply, entitlement, spend, reserve } = await setup();
        await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
        await apply(active(userId));
        await apply(
          paid("ord_p3", "host_pass", userId, "sub_1", PERIOD_3),
          NOW_MS + 1,
        );
        await apply(active(userId, { expiresAt: PERIOD_3 }), NOW_MS + 2);
        const failAll = await reserve(3);
        await spend({ passCreditBalance: 400 });
        const before = await entitlement();

        const late = paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2);
        expect((await apply(late, deliveredAt)).status).toBe("processed");
        expect((await apply(late, deliveredAt)).status).toBe("ignored");
        expect(await entitlement()).toEqual(before);
        const heldPeriod = await t.run(async (ctx) =>
          before?.passPeriodId ? ctx.db.get(before.passPeriodId) : null,
        );
        expect(heldPeriod).toMatchObject({
          orderId: "ord_p3",
          periodEnd: PERIOD_3,
        });
        expect(
          await t.run((ctx) => ctx.db.query("hostPassPeriods").collect()),
        ).toHaveLength(3);

        await failAll();
        expect((await entitlement())?.passCreditBalance).toBe(403);

        await apply(refunded("ord_p2", 1), deliveredAt + 1);
        expect((await entitlement())?.passCreditBalance).toBe(403);
        await apply(refunded("ord_p3", 1), deliveredAt + 2);
        expect((await entitlement())?.passCreditBalance).toBe(0);
      },
    );

    it("ignores an older renewal when only the newer order has arrived", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await apply(paid("ord_p3", "host_pass", userId, "sub_1", PERIOD_3));
      await spend({ passCreditBalance: 400 });
      const before = await entitlement();

      await apply(paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2));
      expect(await entitlement()).toEqual(before);
    });

    it.each([
      ["ending before the new one", PERIOD_2],
      ["ending after the new one", PERIOD_3 + DAY_MS],
      ["without period data", undefined],
    ])(
      "ignores a cancelled subscription's late renewal %s",
      async (_label, periodEnd) => {
        const { t, userId, apply, entitlement } = await setup();
        await apply(paid("ord_sub1_p1", "host_pass", userId, "sub_1", PERIOD_1));
        await apply(active(userId));
        await apply(
          active(userId, { polarSubscriptionId: "sub_2", expiresAt: PERIOD_3 }),
          NOW_MS + 1,
        );
        await t.run(async (ctx) => {
          const row = await ctx.db.query("hostEntitlements").unique();
          if (!row) throw new Error("missing entitlement");
          await ctx.db.patch(row._id, {
            passCreditBalance: 200,
            oneTimePasses: [
              {
                orderId: "ord_extra",
                credits: 50,
                startsAt: NOW_MS,
                expiresAt: PERIOD_3,
              },
            ],
          });
        });
        const before = await entitlement();
        expect(before?.passPeriodId).toBeDefined();

        await apply(
          paid("ord_sub1_p2", "host_pass", userId, "sub_1", periodEnd),
          NOW_MS + 2,
        );
        expect(await entitlement()).toEqual(before);
      },
    );

    it("credits a new subscription whose first order arrives before its activation", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await spend({ passCreditBalance: 20 });

      await apply(
        paid("ord_sub2_p1", "host_pass", userId, "sub_2", PERIOD_2),
        NOW_MS + 1,
      );
      await apply(
        active(userId, { polarSubscriptionId: "sub_2", expiresAt: PERIOD_2 }),
        NOW_MS + 2,
      );
      expect(await entitlement()).toMatchObject({
        polarSubscriptionId: "sub_2",
        passCreditBalance: 700,
      });
    });

    it("credits a renewal that ends before stacked one-time passes do", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(active(userId));
      await apply(paid("ord_a", "host_pass", userId));
      await apply(paid("ord_b", "host_pass", userId));
      expect((await entitlement())?.expiresAt).toBe(PERIOD_3);
      await spend({ passCreditBalance: 10 });

      await apply(paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2));
      expect((await entitlement())?.passCreditBalance).toBe(700);
    });

    const refundWithPeriod = (userId: string) =>
      refunded("ord_p1", 1, {
        userId,
        productKind: "host_pass",
        polarSubscriptionId: "sub_1",
        periodEnd: PERIOD_1,
      });

    it("keeps a full refund in force in every delivery order", async () => {
      const deliveries = {
        activate: (userId: string) => active(userId),
        pay: (userId: string) =>
          paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1),
        refund: refundWithPeriod,
      };
      const orders: Array<Array<keyof typeof deliveries>> = [
        ["activate", "pay", "refund"],
        ["activate", "refund", "pay"],
        ["pay", "activate", "refund"],
        ["pay", "refund", "activate"],
        ["refund", "activate", "pay"],
        ["refund", "pay", "activate"],
      ];

      for (const order of orders) {
        const { userId, apply, entitlement } = await setup();
        for (const step of order) {
          await apply(deliveries[step](userId));
        }
        await apply(active(userId), NOW_MS + 1);
        expect(
          (await entitlement())?.passCreditBalance,
          order.join(" -> "),
        ).toBe(0);
      }
    });

    it("applies a full refund that named only the order once the order is paid", async () => {
      const { userId, apply, entitlement } = await setup();
      await apply(refunded("ord_p1", 1));
      await apply(active(userId));
      await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
      expect((await entitlement())?.passCreditBalance).toBe(0);
    });
  });

  describe("subscription product matching", () => {
    it.each(["subscription.active", "subscription.updated"] as const)(
      "refuses Host Pass access on %s for an unmapped product",
      async (kind) => {
        const { t, userId, apply, entitlement } = await setup();
        const result = await apply({
          kind,
          eventType: kind,
          polarSubscriptionId: "sub_other",
          status: "active",
          userId,
          productId: "prod_unknown",
          expiresAt: PERIOD_1,
        } as WebhookEvent);

        expect(result.status).toBe("unfulfilled");
        expect(await entitlement()).toBeNull();
        expect(
          await t.run((ctx) => ctx.db.query("polarWebhookEvents").collect()),
        ).toHaveLength(0);
      },
    );

    it.each([
      ["subscription.active", "product_id", undefined, "prod_pass"],
      ["subscription.updated", "product_id", undefined, "prod_pass"],
      ["subscription.active", "POLAR_PRODUCT_HOST_PASS_ID", "prod_pass", undefined],
      ["subscription.updated", "POLAR_PRODUCT_HOST_PASS_ID", "prod_pass", undefined],
    ])(
      "sends %s to reconciliation when %s is missing",
      async (type, _missing, productId, configuredId) => {
        process.env.POLAR_WEBHOOK_SECRET = TEST_SECRET_WHSEC;
        if (configuredId) process.env.POLAR_PRODUCT_HOST_PASS_ID = configuredId;
        const { t, userId, entitlement } = await setup();
        const rawBody = JSON.stringify({
          type,
          data: {
            id: "sub_1",
            status: "active",
            product_id: productId,
            metadata: { userId, productKind: "host_pass" },
          },
        });
        const webhookId = "wh_unproven_product";
        const webhookTimestamp = String(Math.floor(Date.now() / 1000));
        const response = await t.fetch("/webhooks/polar", {
          method: "POST",
          headers: {
            "webhook-id": webhookId,
            "webhook-timestamp": webhookTimestamp,
            "webhook-signature": await signStandardWebhook({
              secret: TEST_SECRET_WHSEC,
              webhookId,
              webhookTimestamp,
              rawBody,
            }),
          },
          body: rawBody,
        });

        expect(response.status).toBe(202);
        expect(await response.json()).toMatchObject({ status: "unfulfilled" });
        expect(await entitlement()).toBeNull();
        expect(
          await t.run((ctx) => ctx.db.query("hostPassPeriods").collect()),
        ).toHaveLength(0);
      },
    );

    it.each(["host_pass", "credits_100", "credits_500"])(
      "does not trust %s metadata on an order it cannot match by product id",
      (productKind) => {
        const kindFor = (
          productId: string | undefined,
          productIdMap: Parameters<typeof parsePolarWebhookEvent>[1],
        ) => {
          const parsed = parsePolarWebhookEvent(
            JSON.stringify({
              type: "order.paid",
              data: {
                id: "ord_1",
                product_id: productId,
                metadata: { productKind },
              },
            }),
            productIdMap,
          );
          if (!parsed.ok || parsed.event.kind !== "order.paid") {
            throw new Error("expected a paid order");
          }
          return parsed.event.productKind;
        };

        expect(
          kindFor("prod_other", { hostPassProductId: "prod_pass" }),
        ).toBeUndefined();
        expect(kindFor("prod_other", {})).toBeUndefined();
        expect(
          kindFor(undefined, { credits100ProductId: "prod_100" }),
        ).toBeUndefined();
      },
    );

    it("does not let host_pass metadata override a different product id", () => {
      const kindFor = (productId: string) => {
        const parsed = parsePolarWebhookEvent(
          JSON.stringify({
            type: "subscription.active",
            data: {
              id: "sub_1",
              product_id: productId,
              metadata: { productKind: "host_pass" },
            },
          }),
          { hostPassProductId: "prod_pass" },
        );
        if (!parsed.ok || parsed.event.kind !== "subscription.active") {
          throw new Error("expected an activation");
        }
        return parsed.event.productKind;
      };

      expect(kindFor("prod_pass")).toBe("host_pass");
      expect(kindFor("prod_other")).toBeUndefined();
    });
  });

  it("reads the paid period and buyer from order payloads", () => {
    const periodEnd = "2026-05-20T18:00:00.000Z";
    const data = {
      id: "ord_1",
      subscription_id: "sub_1",
      subscription: { current_period_end: periodEnd },
      status: "refunded",
      metadata: { userId: "user_1", productKind: "host_pass" },
    };
    for (const type of ["order.paid", "order.refunded"]) {
      expect(
        parsePolarWebhookEvent(JSON.stringify({ type, data })),
      ).toMatchObject({
        ok: true,
        event: {
          kind: type,
          userId: "user_1",
          productKind: "host_pass",
          polarSubscriptionId: "sub_1",
          periodEnd: Date.parse(periodEnd),
        },
      });
    }
  });

  describe("refunds that arrive before fulfilment", () => {
    it.each([
      [0.5, 150],
      [1, 0],
    ])(
      "nets a %d refund out of an unmatched Party Pack",
      async (fraction, expected) => {
        const { t, userId, apply, entitlement } = await setup();
        expect((await apply(paid("ord_1", "credits_100"))).status).toBe(
          "unfulfilled",
        );
        await apply(refunded("ord_1", fraction));

        await apply(paid("ord_1", "credits_100", userId));
        await apply(paid("ord_1", "credits_100", userId));
        expect((await entitlement())?.creditBalance ?? 0).toBe(expected);
        expect(
          await t.run((ctx) => ctx.db.query("polarOrders").unique()),
        ).toMatchObject({ refundedFraction: fraction });
      },
    );

    it("remembers a partial refund for an order it has never seen", async () => {
      const { userId, apply, entitlement } = await setup();
      await apply(refunded("ord_1", 0.5));
      await apply(paid("ord_1", "credits_100", userId));
      expect((await entitlement())?.creditBalance).toBe(150);

      await apply(refunded("ord_1", 0.25));
      expect((await entitlement())?.creditBalance).toBe(150);
      await apply(refunded("ord_1", 1));
      expect((await entitlement())?.creditBalance).toBe(0);
    });

    it("nets a partial refund out of a subscription order exactly once", async () => {
      const { userId, apply, entitlement } = await setup();
      const subscription = {
        userId,
        productKind: "host_pass" as const,
        polarSubscriptionId: "sub_1",
        periodEnd: PERIOD_1,
      };
      await apply(active(userId));
      await apply(refunded("ord_p1", 0.5, subscription));
      expect((await entitlement())?.passCreditBalance).toBe(350);
      await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
      expect((await entitlement())?.passCreditBalance).toBe(350);
    });
  });

  describe("one-time pass refunds", () => {
    it("leaves Purchase B alone when expired Purchase A is refunded", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(paid("ord_a", "host_pass", userId));
      const boughtB = NOW_MS + 40 * DAY_MS;
      await apply(paid("ord_b", "host_pass", userId), boughtB);
      await spend({ passCreditBalance: 650 });

      await apply(refunded("ord_a", 1), boughtB + DAY_MS);
      expect(await entitlement()).toMatchObject({
        plan: "host_pass",
        passCreditBalance: 650,
        expiresAt: boughtB + 30 * DAY_MS,
      });
    });

    it("takes back only Purchase A's unused share of a stacked pass", async () => {
      const { userId, apply, entitlement, spend } = await setup();
      await apply(paid("ord_a", "host_pass", userId));
      await spend({ passCreditBalance: 400 });
      const boughtB = NOW_MS + 5 * DAY_MS;
      await apply(paid("ord_b", "host_pass", userId), boughtB);
      expect(await entitlement()).toMatchObject({
        passCreditBalance: 1100,
        expiresAt: NOW_MS + 60 * DAY_MS,
      });

      await apply(refunded("ord_a", 1), boughtB);
      expect(await entitlement()).toMatchObject({
        plan: "host_pass",
        passCreditBalance: 700,
        expiresAt: boughtB + 30 * DAY_MS,
      });

      await apply(refunded("ord_b", 1), boughtB + 28 * DAY_MS);
      expect((await entitlement())?.plan).toBe("free");
    });

    it("leaves a later subscription alone when the one-time pass is refunded", async () => {
      const { userId, apply, entitlement } = await setup();
      await apply(paid("ord_a", "host_pass", userId));
      await apply(active(userId, { expiresAt: PERIOD_2 }), NOW_MS + DAY_MS);
      await apply(refunded("ord_a", 1), NOW_MS + 2 * DAY_MS);
      expect(await entitlement()).toMatchObject({
        plan: "host_pass",
        passCreditBalance: 700,
        expiresAt: PERIOD_2,
      });
    });
  });

  describe("failed generations after a refund", () => {
    it.each([
      ["Party Pack", "credits_100", undefined],
      ["one-time pass", "host_pass", undefined],
      ["subscription pass", "host_pass", "sub_1"],
    ] as const)(
      "restores nothing once the %s is fully refunded",
      async (_label, productKind, subscriptionId) => {
        const { userId, apply, entitlement, reserve } = await setup();
        await apply(
          paid("ord_1", productKind, userId, subscriptionId, PERIOD_1),
        );
        if (subscriptionId) await apply(active(userId));
        const failAll = await reserve(3);
        await apply(refunded("ord_1", 1));
        await failAll();

        const after = await entitlement();
        expect(after?.creditBalance).toBe(0);
        expect(after?.passCreditBalance ?? 0).toBe(0);
      },
    );

    it("still restores reservations a partial refund did not reach", async () => {
      const { userId, apply, entitlement, reserve } = await setup();
      await apply(paid("ord_1", "credits_100", userId));
      const failAll = await reserve(3);
      await apply(refunded("ord_1", 0.5));
      await failAll();
      expect((await entitlement())?.creditBalance).toBe(150);
    });

    it("still restores credits bought after the refund", async () => {
      const { userId, apply, entitlement, reserve } = await setup();
      await apply(paid("ord_1", "credits_100", userId));
      await apply(refunded("ord_1", 1));
      await apply(paid("ord_2", "credits_100", userId));
      const failAll = await reserve(3);
      expect((await entitlement())?.creditBalance).toBe(297);
      await failAll();
      expect((await entitlement())?.creditBalance).toBe(300);
    });

    it("does not carry last period's failed generations into a renewed pass", async () => {
      const { userId, apply, entitlement, reserve } = await setup();
      await apply(paid("ord_p1", "host_pass", userId, "sub_1", PERIOD_1));
      await apply(active(userId));
      const failAll = await reserve(3);
      await apply(paid("ord_p2", "host_pass", userId, "sub_1", PERIOD_2));
      await failAll();
      expect((await entitlement())?.passCreditBalance).toBe(700);
    });
  });
});

describe("Polar checkout payload construction and response parsing via fetch seam", () => {
  const configuredEnv: PolarEnv = {
    POLAR_ACCESS_TOKEN: "polar_oat_secret_token",
    POLAR_WEBHOOK_SECRET: TEST_SECRET_WHSEC,
    POLAR_SERVER: "sandbox",
    POLAR_PRODUCT_HOST_PASS_ID: "prod_host_pass_123",
    POLAR_PRODUCT_CREDITS_100_ID: "prod_credits_100_123",
    POLAR_PRODUCT_CREDITS_500_ID: "prod_credits_500_123",
    SITE_URL: "https://prompty.app",
  };

  it("reports billing configuration readiness accurately", () => {
    expect(isPolarBillingConfigured({})).toBe(false);
    expect(
      isPolarBillingConfigured({
        POLAR_ACCESS_TOKEN: "tok",
        POLAR_WEBHOOK_SECRET: "sec",
      }),
    ).toBe(false);
    expect(isPolarBillingConfigured(configuredEnv)).toBe(true);
  });

  it("sends sandbox checkout request with bearer auth, product id, email, success_url, and metadata", async () => {
    const recorded: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      recorded.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          id: "chk_sandbox_001",
          url: "https://sandbox.polar.sh/checkout/chk_sandbox_001",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    };

    const result = await createPolarCheckoutWithFetch({
      userId: "user_123",
      customerEmail: "host@prompty.app",
      productKind: "host_pass",
      successUrl: "https://prompty.app/app/dashboard?upgraded=1",
      env: configuredEnv,
      fetchFn: fakeFetch,
    });

    expect(result).toEqual({
      ok: true,
      checkoutId: "chk_sandbox_001",
      checkoutUrl: "https://sandbox.polar.sh/checkout/chk_sandbox_001",
    });

    expect(recorded).toHaveLength(1);
    expect(recorded[0].url).toBe(POLAR_SANDBOX_CHECKOUTS_URL);
    expect(recorded[0].init?.method).toBe("POST");
    expect(recorded[0].init?.headers).toEqual({
      Authorization: "Bearer polar_oat_secret_token",
      "Content-Type": "application/json",
      Accept: "application/json",
    });
    expect(JSON.parse(String(recorded[0].init?.body))).toEqual({
      products: ["prod_host_pass_123"],
      customer_email: "host@prompty.app",
      success_url: "https://prompty.app/app/dashboard?upgraded=1",
      metadata: {
        userId: "user_123",
        productKind: "host_pass",
      },
    });
  });

  it("targets production Polar API when POLAR_SERVER is not sandbox", async () => {
    let calledUrl = "";
    const fakeFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response(
        JSON.stringify({
          id: "chk_prod_001",
          url: "https://buy.polar.sh/chk_prod_001",
        }),
        { status: 200 },
      );
    };

    const result = await createPolarCheckoutWithFetch({
      userId: "user_prod",
      customerEmail: "prod@prompty.app",
      productKind: "credits_500",
      env: { ...configuredEnv, POLAR_SERVER: "production" },
      fetchFn: fakeFetch,
    });

    expect(calledUrl).toBe(POLAR_PRODUCTION_CHECKOUTS_URL);
    expect(result).toEqual({
      ok: true,
      checkoutId: "chk_prod_001",
      checkoutUrl: "https://buy.polar.sh/chk_prod_001",
    });
  });

  it("returns typed failures for unconfigured env, invalid successUrl, HTTP errors, and malformed responses", async () => {
    const unconfigured = await createPolarCheckoutWithFetch({
      userId: "user_1",
      productKind: "host_pass",
      env: {},
    });
    expect(unconfigured.ok).toBe(false);

    const invalidReturnUrl = await createPolarCheckoutWithFetch({
      userId: "user_1",
      productKind: "credits_100",
      successUrl: "javascript:alert(1)",
      env: configuredEnv,
    });
    expect(invalidReturnUrl.ok).toBe(false);

    const providerError = await createPolarCheckoutWithFetch({
      userId: "user_1",
      productKind: "credits_100",
      env: configuredEnv,
      fetchFn: async () => new Response("Unauthorized", { status: 401 }),
    });
    expect(providerError).toEqual({
      ok: false,
      error: "Unable to start checkout (provider returned 401).",
    });

    expect(parsePolarCheckoutResponse(null).ok).toBe(false);
    expect(parsePolarCheckoutResponse({ id: "chk_1", url: "ftp://bad" }).ok).toBe(
      false,
    );
  });
});
