import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import {
  DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
  DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT,
  DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT,
  DEFAULT_DAILY_HOST_IMAGE_LIMIT,
  DEFAULT_DAILY_PAID_GLOBAL_IMAGE_LIMIT,
  evaluateGenerationQuota,
  findGameQuotaShortfall,
  getUtcDayKey,
  parseNonNegativeIntEnv,
  parseQuotaConfig,
  type QuotaLimitsConfig,
} from "../lib/quota";

const BASE_CONFIG: QuotaLimitsConfig = {
  dailyGlobalImageLimit: DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
  dailyPaidGlobalImageLimit: DEFAULT_DAILY_PAID_GLOBAL_IMAGE_LIMIT,
  dailyHostImageLimit: DEFAULT_DAILY_HOST_IMAGE_LIMIT,
  dailyGuestSoloImageLimit: DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT,
  dailyGuestHostImageLimit: DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT,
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
        dailyGlobalImageLimit: 1000,
        dailyPaidGlobalImageLimit: 5000,
        dailyHostImageLimit: 40,
        dailyGuestSoloImageLimit: 120,
        dailyGuestHostImageLimit: 240,
      });
    });

    it("accepts positive integers and zero as an explicit kill switch", () => {
      expect(
        parseQuotaConfig({
          DAILY_GLOBAL_IMAGE_LIMIT: "500",
          DAILY_PAID_GLOBAL_IMAGE_LIMIT: "900",
          DAILY_HOST_IMAGE_LIMIT: "0",
          DAILY_GUEST_SOLO_IMAGE_LIMIT: "40",
          DAILY_GUEST_HOST_IMAGE_LIMIT: "80",
        }),
      ).toEqual({
        dailyGlobalImageLimit: 500,
        dailyPaidGlobalImageLimit: 900,
        dailyHostImageLimit: 0,
        dailyGuestSoloImageLimit: 40,
        dailyGuestHostImageLimit: 80,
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
        remaining: 35,
        globalRemaining: 990,
        hostRemaining: 35,
        usesCredit: false,
        cacheHitExempt: false,
      });
    });

    it("blocks with global_daily_limit when the global cap is reached", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 1000,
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
        hostUsedToday: 40,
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
        globalUsedToday: 997,
        hostUsedToday: 0,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision.allowed).toBe(true);
      if (decision.allowed) {
        expect(decision.remaining).toBe(3);
        expect(decision.globalRemaining).toBe(3);
        expect(decision.hostRemaining).toBe(40);
      }
    });
  });

  describe("paid entitlements", () => {
    const activePass = {
      plan: "host_pass" as const,
      creditBalance: 0,
      passCreditBalance: 700,
      expiresAt: NOW + 60_000,
    };

    it("spends the free allowance, then the pass allowance, then prepaid credits", () => {
      const evaluate = (hostUsedToday: number, passCreditBalance: number) =>
        evaluateGenerationQuota({
          globalUsedToday: 0,
          hostUsedToday,
          entitlement: { ...activePass, passCreditBalance, creditBalance: 12 },
          config: BASE_CONFIG,
          now: NOW,
        });

      expect(evaluate(10, 700)).toMatchObject({
        allowed: true,
        remaining: 742,
        usesCredit: false,
      });
      expect(evaluate(40, 700)).toMatchObject({
        remaining: 712,
        usesCredit: true,
        creditSource: "host_pass",
      });
      expect(evaluate(40, 0)).toMatchObject({
        remaining: 12,
        usesCredit: true,
        creditSource: "prepaid",
      });
    });

    it("ignores the pass allowance once the pass has expired", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 40,
        hostUsedToday: 40,
        entitlement: { ...activePass, expiresAt: NOW - 1 },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision).toMatchObject({
        allowed: false,
        reason: "host_daily_limit",
      });
    });

    it("measures paid hosts against the paid global cap instead of the free one", () => {
      const evaluate = (
        globalUsedToday: number,
        entitlement: Parameters<
          typeof evaluateGenerationQuota
        >[0]["entitlement"],
      ) =>
        evaluateGenerationQuota({
          globalUsedToday,
          hostUsedToday: 10,
          entitlement,
          config: BASE_CONFIG,
          now: NOW,
        });
      const prepaid = { plan: "credits" as const, creditBalance: 5 };

      expect(evaluate(1000, null)).toMatchObject({
        allowed: false,
        reason: "global_daily_limit",
      });
      expect(evaluate(1000, activePass).allowed).toBe(true);
      expect(evaluate(1000, prepaid).allowed).toBe(true);
      expect(evaluate(5000, prepaid)).toMatchObject({
        allowed: false,
        reason: "paid_global_daily_limit",
      });
    });

    it("blocks the credits plan when the allowance and balance are both spent", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 40,
        hostUsedToday: 40,
        entitlement: { plan: "credits", creditBalance: 0 },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(decision).toMatchObject({
        allowed: false,
        reason: "host_daily_limit",
        remaining: 0,
      });
    });
  });

  describe("findGameQuotaShortfall", () => {
    const input = {
      globalUsedToday: 0,
      hostUsedToday: 20,
      entitlement: null,
      config: BASE_CONFIG,
      now: NOW,
    };

    it("passes a game that exactly fits and blocks one image more", () => {
      expect(findGameQuotaShortfall(input, 20)).toBeNull();
      expect(findGameQuotaShortfall(input, 21)).toMatchObject({
        reason: "host_daily_limit",
        requiredImages: 21,
        remainingImages: 20,
      });
    });

    it("blames the global cap when the host still has allowance", () => {
      expect(
        findGameQuotaShortfall({ ...input, globalUsedToday: 990 }, 12),
      ).toMatchObject({ reason: "global_daily_limit", remainingImages: 10 });
    });
  });

  describe("guest solo isolated daily quota", () => {
    it("blocks anonymous solo with guest_solo_daily_limit without touching authenticated global pool", () => {
      const blockedGuest = evaluateGenerationQuota({
        globalUsedToday: 0,
        guestSoloUsedToday: 120,
        hostUsedToday: 0,
        isGuestSolo: true,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(blockedGuest.allowed).toBe(false);
      if (!blockedGuest.allowed) {
        expect(blockedGuest.reason).toBe("guest_solo_daily_limit");
        expect(blockedGuest.remaining).toBe(0);
      }

      const paidHostAllowed = evaluateGenerationQuota({
        globalUsedToday: 0,
        guestSoloUsedToday: 120,
        hostUsedToday: 0,
        isGuestSolo: false,
        entitlement: {
          plan: "host_pass",
          creditBalance: 0,
          expiresAt: NOW + 60_000,
        },
        config: BASE_CONFIG,
        now: NOW,
      });

      expect(paidHostAllowed.allowed).toBe(true);
      if (paidHostAllowed.allowed) {
        expect(paidHostAllowed.globalRemaining).toBe(5000);
      }
    });

    it("keeps anonymous solo playable when both authenticated pools are exhausted and reports its own shortfall", () => {
      const guest = {
        globalUsedToday: 5000,
        guestSoloUsedToday: 112,
        hostUsedToday: 0,
        isGuestSolo: true,
        entitlement: null,
        config: BASE_CONFIG,
        now: NOW,
      };

      expect(findGameQuotaShortfall(guest, 8)).toBeNull();
      expect(
        findGameQuotaShortfall({ ...guest, guestSoloUsedToday: 113 }, 8),
      ).toMatchObject({
        reason: "guest_solo_daily_limit",
        requiredImages: 8,
        remainingImages: 7,
      });
    });
  });

  describe("cache-hit exemption", () => {
    it("allows cache hits even when global and host limits are completely exhausted", () => {
      const decision = evaluateGenerationQuota({
        globalUsedToday: 500,
        hostUsedToday: 500,
        entitlement: {
          plan: "credits",
          creditBalance: 0,
        },
        config: {
          dailyGlobalImageLimit: 0,
          dailyPaidGlobalImageLimit: 0,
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
        await ctx.db.insert("hostEntitlements", {
          userId: hostId,
          plan: "credits",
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

    const firstBatch = await t.mutation(internal.game.reserveGenerationSlots, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      promptIds: [promptIds[0], promptIds[1]],
      dailyGlobalImageLimit: 0,
      dailyPaidGlobalImageLimit: 100,
      dailyHostImageLimit: 1,
      now: NOW,
    });

    expect(firstBatch[0].allowed).toBe(true);
    expect(firstBatch[0].usesCredit).toBe(false);
    expect(firstBatch[1].allowed).toBe(true);
    expect(firstBatch[1].usesCredit).toBe(true);

    const secondBatch = await t.mutation(internal.game.reserveGenerationSlots, {
      dayKey,
      hostUserId,
      roomId,
      roundId,
      provider: "fal",
      model: "fal/flux-schnell",
      promptIds: [promptIds[2]],
      dailyGlobalImageLimit: 0,
      dailyPaidGlobalImageLimit: 100,
      dailyHostImageLimit: 1,
      now: NOW,
    });
    expect(secondBatch[0].allowed).toBe(false);

    const midUsage = await t.query(internal.game.getQuotaUsageAndEntitlement, {
      hostUserId,
      dayKey,
    });
    expect(midUsage.hostUsedToday).toBe(2);
    expect(midUsage.entitlement?.creditBalance).toBe(0);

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
