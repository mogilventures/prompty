import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import {
  DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
  DEFAULT_DAILY_HOST_IMAGE_LIMIT,
  evaluateGenerationQuota,
  getUtcDayKey,
  parseNonNegativeIntEnv,
  parseQuotaConfig,
  type QuotaLimitsConfig,
} from "../lib/quota";

const BASE_CONFIG: QuotaLimitsConfig = {
  dailyGlobalImageLimit: DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
  dailyHostImageLimit: DEFAULT_DAILY_HOST_IMAGE_LIMIT,
};

const NOW = Date.UTC(2026, 3, 20, 15, 30, 0);

describe("quota pure logic", () => {
  describe("getUtcDayKey", () => {
    it("formats timestamps as YYYY-MM-DD in UTC across day boundaries", () => {
      expect(getUtcDayKey(Date.UTC(2026, 3, 20, 0, 0, 0))).toBe("2026-04-20");
      expect(getUtcDayKey(Date.UTC(2026, 3, 20, 23, 59, 59, 999))).toBe(
        "2026-04-20",
      );
      expect(getUtcDayKey(Date.UTC(2026, 3, 21, 0, 0, 0))).toBe("2026-04-21");
    });
  });

  describe("env parsing", () => {
    it("uses defaults when env vars are unset", () => {
      expect(parseQuotaConfig({})).toEqual({
        dailyGlobalImageLimit: 200,
        dailyHostImageLimit: 30,
      });
    });

    it("accepts positive integers and zero as an explicit kill switch", () => {
      expect(
        parseQuotaConfig({
          DAILY_GLOBAL_IMAGE_LIMIT: "500",
          DAILY_HOST_IMAGE_LIMIT: "0",
        }),
      ).toEqual({
        dailyGlobalImageLimit: 500,
        dailyHostImageLimit: 0,
      });
    });

    it.each(["", "   ", "-10", "12.5", "abc", "Infinity", "NaN"])(
      "falls back to default for invalid integer value %j",
      (invalid) => {
        expect(parseNonNegativeIntEnv(invalid, 42)).toBe(42);
      },
    );
  });

  describe("global and free host limits", () => {
    it("allows generation under both global and free host limits", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 10,
        hostUsedToday: 5,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision).toEqual({
        allowed: true,
        remaining: 25,
        globalRemaining: 190,
        hostRemaining: 25,
        usesCredit: false,
        cacheHitExempt: false,
      });
    });

    it("blocks with global_daily_limit when the global cap is reached", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 200,
        hostUsedToday: 1,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.reason).toBe("global_daily_limit");
        expect(decision.remaining).toBe(0);
        expect(decision.globalRemaining).toBe(0);
      }
    });

    it("blocks with host_daily_limit when free host reaches daily cap", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 50,
        hostUsedToday: 30,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.reason).toBe("host_daily_limit");
        expect(decision.remaining).toBe(0);
        expect(decision.hostRemaining).toBe(0);
      }
    });

    it("caps remaining at the smaller of global and host remaining", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 197,
        hostUsedToday: 0,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(true);
      if (decision.allowed) {
        expect(decision.remaining).toBe(3);
        expect(decision.globalRemaining).toBe(3);
        expect(decision.hostRemaining).toBe(30);
      }
    });
  });

  describe("Polar-ready entitlement overrides", () => {
    it("allows higher daily usage for an active host_pass entitlement", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 60,
        hostUsedToday: 45,
        entitlement: {
          plan: "host_pass",
          dailyImageLimit: 150,
          creditBalance: 0,
          expiresAt: NOW + 60_000,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision).toEqual({
        allowed: true,
        remaining: 105,
        globalRemaining: 140,
        hostRemaining: 105,
        usesCredit: false,
        cacheHitExempt: false,
      });
    });

    it("falls back to free daily limit when a host_pass entitlement is expired", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 40,
        hostUsedToday: 30,
        entitlement: {
          plan: "host_pass",
          dailyImageLimit: 150,
          creditBalance: 0,
          expiresAt: NOW - 1,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.reason).toBe("host_daily_limit");
        expect(decision.remaining).toBe(0);
      }
    });

    it("still enforces the global daily cap for paid host_pass users", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 200,
        hostUsedToday: 10,
        entitlement: {
          plan: "host_pass",
          dailyImageLimit: 500,
          creditBalance: 0,
          expiresAt: NOW + 60_000,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.reason).toBe("global_daily_limit");
        expect(decision.remaining).toBe(0);
      }
    });

    it("uses daily allowance first and then prepaid credits on the credits plan", () => {
      const withinDaily = evaluateGenerationQuota({
        globalUsedToday: 10,
        hostUsedToday: 10,
        entitlement: {
          plan: "credits",
          dailyImageLimit: 30,
          creditBalance: 12,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(withinDaily).toEqual({
        allowed: true,
        remaining: 32,
        globalRemaining: 190,
        hostRemaining: 32,
        usesCredit: false,
        cacheHitExempt: false,
      });

      const usingCredit = evaluateGenerationQuota({
        globalUsedToday: 35,
        hostUsedToday: 30,
        entitlement: {
          plan: "credits",
          dailyImageLimit: 30,
          creditBalance: 12,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(usingCredit).toEqual({
        allowed: true,
        remaining: 12,
        globalRemaining: 165,
        hostRemaining: 12,
        usesCredit: true,
        cacheHitExempt: false,
      });
    });

    it("blocks credits plan when both daily allowance and creditBalance are exhausted", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 40,
        hostUsedToday: 30,
        entitlement: {
          plan: "credits",
          dailyImageLimit: 30,
          creditBalance: 0,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.reason).toBe("host_daily_limit");
        expect(decision.remaining).toBe(0);
      }
    });
  });

  describe("cache-hit exemption", () => {
    it("allows cache hits even when global and host limits are completely exhausted", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 500,
        hostUsedToday: 500,
        entitlement: {
          plan: "credits",
          dailyImageLimit: 0,
          creditBalance: 0,
        },
        config: {
          dailyGlobalImageLimit: 0,
          dailyHostImageLimit: 0,
        },
        now: NOW,
        cacheHit: true,
      });

      expect(decision).toEqual({
        allowed: true,
        remaining: 0,
        globalRemaining: 0,
        hostRemaining: 0,
        usesCredit: false,
        cacheHitExempt: true,
      });
    });
  });
});

describe("generationLedger, hostEntitlements, and imageCache Convex functions", () => {
  it("counts only non-cached succeeded ledger entries and deducts credits atomically", async () => {
    const t = convexTest(schema);

    const { hostUserId, otherUserId, roomId, roundId } = await t.run(
      async (ctx) => {
        const hostId = await ctx.db.insert("users", { name: "Host" });
        const otherId = await ctx.db.insert("users", { name: "Other" });
        const rId = await ctx.db.insert("rooms", {
          code: "ABC123",
          name: "Test Room",
          hostId,
          status: "playing",
          settings: {
            maxPlayers: 8,
            roundsPerGame: 3,
            timePerRound: 60,
            isPrivate: false,
            allowLateJoin: true,
          },
          createdAt: NOW,
        });
        const cardId = await ctx.db.insert("questionCards", {
          text: "Draw a cat",
          isActive: true,
        });
        const rndId = await ctx.db.insert("rounds", {
          roomId: rId,
          roundNumber: 1,
          questionCardId: cardId,
          status: "generating",
          startedAt: NOW,
        });

        await ctx.db.insert("hostEntitlements", {
          userId: hostId,
          plan: "credits",
          dailyImageLimit: 1,
          creditBalance: 5,
          polarCustomerId: "cus_test_123",
          updatedAt: NOW,
        });

        return {
          hostUserId: hostId,
          otherUserId: otherId,
          roomId: rId,
          roundId: rndId,
        };
      },
    );

    const dayKey = getUtcDayKey(NOW);

    // 1. Succeeded non-cached image by host (consumes 1 daily slot + 1 credit)
    await t.mutation(internal.game.recordGenerationLedger, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      estimatedCostUsd: 0.003,
      cacheHit: false,
      status: "succeeded",
      consumeCredit: true,
      createdAt: NOW,
    });

    // 2. Cache hit by host (must NOT count toward quota or deduct credits)
    await t.mutation(internal.game.recordGenerationLedger, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      estimatedCostUsd: 0,
      cacheHit: true,
      status: "succeeded",
      consumeCredit: true,
      createdAt: NOW + 1,
    });

    // 3. Failed and quota_blocked entries (must NOT count toward quota)
    await t.mutation(internal.game.recordGenerationLedger, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "google",
      model: "google/gemini-2.5-flash-image",
      estimatedCostUsd: 0,
      cacheHit: false,
      status: "failed",
      createdAt: NOW + 2,
    });
    await t.mutation(internal.game.recordGenerationLedger, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "quota",
      model: "google/gemini-2.5-flash-image",
      estimatedCostUsd: 0,
      cacheHit: false,
      status: "quota_blocked",
      createdAt: NOW + 3,
    });

    // 4. Succeeded non-cached image by another host on the same day (counts in global only)
    await t.mutation(internal.game.recordGenerationLedger, {
      dayKey,
      hostUserId: otherUserId,
      roomId,
      roundId,
      provider: "google",
      model: "google/gemini-2.5-flash-image",
      estimatedCostUsd: 0.039,
      cacheHit: false,
      status: "succeeded",
      createdAt: NOW + 4,
    });

    const usage = await t.query(internal.game.getQuotaUsageAndEntitlement, {
      hostUserId,
      dayKey,
    });

    expect(usage.globalUsedToday).toBe(2);
    expect(usage.hostUsedToday).toBe(1);
    expect(usage.entitlement).toEqual({
      plan: "credits",
      dailyImageLimit: 1,
      creditBalance: 4,
    });
  });

  it("stores, reuses, increments generationCount, and expires imageCache entries", async () => {
    const t = convexTest(schema);

    const storageId = await t.run(async (ctx) => {
      return await ctx.storage.store(
        new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/webp" }),
      );
    });

    await t.mutation(internal.game.storeImageCache, {
      promptHash: "hash_live",
      imageUrl: "https://example.invalid/initial.webp",
      storageId,
      model: "fal/flux-schnell",
      originalPrompt: "wizard cat",
      questionText: "Draw a superhero who",
      ttlMs: 10_000,
      now: NOW,
    });

    // Hit before expiry bumps generationCount and lastUsedAt
    const hit = await t.mutation(internal.game.lookupAndTouchImageCache, {
      promptHashes: ["hash_missing", "hash_live"],
      now: NOW + 5_000,
    });

    expect(hit.hit).toBe(true);
    if (hit.hit) {
      expect(hit.storageId).toBe(storageId);
      expect(hit.model).toBe("fal/flux-schnell");
      expect(hit.promptHash).toBe("hash_live");
    }

    const updatedDoc = await t.run(async (ctx) => {
      return await ctx.db
        .query("imageCache")
        .withIndex("by_hash", (q) => q.eq("promptHash", "hash_live"))
        .unique();
    });
    expect(updatedDoc?.metadata?.generationCount).toBe(2);
    expect(updatedDoc?.lastUsedAt).toBe(NOW + 5_000);

    // Miss after TTL expires
    const expiredMiss = await t.mutation(
      internal.game.lookupAndTouchImageCache,
      {
        promptHashes: ["hash_live"],
        now: NOW + 10_001,
      },
    );
    expect(expiredMiss).toEqual({ hit: false });
  });

  it("atomically reserves quota slots & credits across concurrent rounds and refunds credits on failure", async () => {
    const t = convexTest(schema);
    const { hostUserId, roomId, roundId, promptIds } = await t.run(
      async (ctx) => {
        const hostId = await ctx.db.insert("users", { name: "Host" });
        const rId = await ctx.db.insert("rooms", {
          code: "RES123",
          name: "Reserve Room",
          hostId,
          status: "playing",
          settings: {
            maxPlayers: 8,
            roundsPerGame: 3,
            timePerRound: 60,
            isPrivate: false,
            allowLateJoin: true,
          },
          createdAt: NOW,
        });
        const pId = await ctx.db.insert("players", {
          roomId: rId,
          userId: hostId,
          status: "connected",
          isHost: true,
          score: 0,
          joinedAt: NOW,
          lastSeenAt: NOW,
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
          startedAt: NOW,
        });
        const pr1 = await ctx.db.insert("prompts", {
          roundId: rndId,
          playerId: pId,
          text: "Prompt 1",
          submittedAt: NOW,
        });
        const pr2 = await ctx.db.insert("prompts", {
          roundId: rndId,
          playerId: pId,
          text: "Prompt 2",
          submittedAt: NOW,
        });
        const pr3 = await ctx.db.insert("prompts", {
          roundId: rndId,
          playerId: pId,
          text: "Prompt 3",
          submittedAt: NOW,
        });
        // Daily limit 1 + 1 prepaid credit = 2 total allowed images
        await ctx.db.insert("hostEntitlements", {
          userId: hostId,
          plan: "credits",
          dailyImageLimit: 1,
          creditBalance: 1,
          updatedAt: NOW,
        });
        return {
          hostUserId: hostId,
          roomId: rId,
          roundId: rndId,
          promptIds: [pr1, pr2, pr3],
        };
      },
    );

    const dayKey = getUtcDayKey(NOW);

    // Reserve 2 slots first (1 daily + 1 credit), leaving 0 remaining
    const firstBatch = await t.mutation(internal.game.reserveGenerationSlots, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      promptIds: [promptIds[0], promptIds[1]],
      dailyGlobalImageLimit: 100,
      dailyHostImageLimit: 1,
      now: NOW,
    });

    expect(firstBatch[0].allowed).toBe(true);
    expect(firstBatch[0].usesCredit).toBe(false);
    expect(firstBatch[1].allowed).toBe(true);
    expect(firstBatch[1].usesCredit).toBe(true);

    // A second concurrent round reserving before the first batch finishes must be blocked
    const secondBatch = await t.mutation(internal.game.reserveGenerationSlots, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      promptIds: [promptIds[2]],
      dailyGlobalImageLimit: 100,
      dailyHostImageLimit: 1,
      now: NOW,
    });
    expect(secondBatch[0].allowed).toBe(false);

    // Reserved rows count toward usage and credit is already deducted
    const midUsage = await t.query(internal.game.getQuotaUsageAndEntitlement, {
      hostUserId,
      dayKey,
    });
    expect(midUsage.hostUsedToday).toBe(2);
    expect(midUsage.entitlement?.creditBalance).toBe(0);

    // Finalizing the credit-backed reservation as failed refunds the credit and frees the reserved slot
    await t.mutation(internal.game.finalizeGenerationReservation, {
      ledgerId: firstBatch[1].ledgerId,
      status: "failed",
      provider: "fal",
      model: "fal/flux-schnell",
      estimatedCostUsd: 0,
      refundCredit: true,
    });

    const afterRefund = await t.query(internal.game.getQuotaUsageAndEntitlement, {
      hostUserId,
      dayKey,
    });
    expect(afterRefund.hostUsedToday).toBe(1);
    expect(afterRefund.entitlement?.creditBalance).toBe(1);
  });
});
