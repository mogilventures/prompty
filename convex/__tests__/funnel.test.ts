import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { clampEventProps, isInternalEmail } from "../lib/events";
import { getUtcDayKey } from "../lib/quota";
import schema from "../schema";

const ANON_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

async function setupLobby(playerCount = 2) {
  const t = convexTest(schema);
  const { roomId, userIds } = await t.mutation(
    internal.__tests__.fixtures.createTestRoom,
    { playerCount },
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("questionCards", { text: "A card", isActive: true });
    await ctx.db.insert("questionCards", { text: "B card", isActive: true });
  });
  const room = await t.run((ctx) => ctx.db.get(roomId));
  if (!room) throw new Error("missing room");
  return {
    t,
    roomId,
    room,
    hostId: userIds[0],
    host: t.withIdentity({ subject: `${userIds[0]}|session` }),
    imagesNeeded: playerCount * room.settings.roundsPerGame,
  };
}

type Backend = Awaited<ReturnType<typeof setupLobby>>["t"];

const listEvents = (t: Backend) =>
  t.run((ctx) =>
    ctx.db.query("events").withIndex("by_createdAt").collect(),
  );

const spendImages = (
  t: Backend,
  hostUserId: Id<"users">,
  roomId: Id<"rooms">,
  count: number,
) =>
  t.run(async (ctx) => {
    const card = await ctx.db.query("questionCards").first();
    if (!card) throw new Error("missing card");
    const roundId = await ctx.db.insert("rounds", {
      roomId,
      roundNumber: 99,
      questionCardId: card._id,
      status: "complete",
      startedAt: Date.now(),
    });
    for (let i = 0; i < count; i++) {
      await ctx.db.insert("generationLedger", {
        dayKey: getUtcDayKey(Date.now()),
        hostUserId,
        roomId,
        roundId,
        provider: "fal",
        model: "fal/flux-schnell",
        estimatedCostUsd: 0.003,
        cacheHit: false,
        status: "succeeded",
        createdAt: Date.now(),
      });
    }
  });

describe("host funnel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("refuses to start a game the host cannot finish and leaves the lobby open", async () => {
    const { t, host, hostId, roomId, imagesNeeded } = await setupLobby();
    await spendImages(t, hostId, roomId, 40 - imagesNeeded + 1);

    const result = await host.mutation(api.game.startGame, { roomId });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "QUOTA_EXCEEDED",
        reason: "host_daily_limit",
        requiredImages: imagesNeeded,
        remainingImages: imagesNeeded - 1,
      },
    });
    const room = await t.run((ctx) => ctx.db.get(roomId));
    expect(room?.status).toBe("waiting");
    expect(await listEvents(t)).toMatchObject([
      { name: "quota_blocked", props: { stage: "start_game" } },
    ]);
  });

  it("starts the same game once the host has prepaid credits", async () => {
    const { t, host, hostId, roomId } = await setupLobby();
    await spendImages(t, hostId, roomId, 40);
    await t.run((ctx) =>
      ctx.db.insert("hostEntitlements", {
        userId: hostId,
        plan: "credits",
        creditBalance: 300,
        updatedAt: Date.now(),
      }),
    );

    expect(await host.mutation(api.game.startGame, { roomId })).toEqual({
      ok: true,
    });
  });

  it("gives a rematch its own game id and keeps the first game's events", async () => {
    const { t, host, roomId } = await setupLobby();

    await host.mutation(api.game.startGame, { roomId });
    const firstGameId = (await t.run((ctx) => ctx.db.get(roomId)))
      ?.currentGameId;
    await t.mutation(internal.game.endGame, { roomId });
    await host.mutation(api.game.playAgain, { roomId });
    await host.mutation(api.game.startGame, { roomId });
    const secondGameId = (await t.run((ctx) => ctx.db.get(roomId)))
      ?.currentGameId;

    expect(firstGameId).toBeDefined();
    expect(secondGameId).toBeDefined();
    expect(secondGameId).not.toBe(firstGameId);
    expect(
      (await listEvents(t)).map(({ name, gameId }) => ({ name, gameId })),
    ).toEqual([
      { name: "game_started", gameId: firstGameId },
      { name: "game_completed", gameId: firstGameId },
      { name: "rematch_started", gameId: secondGameId },
      { name: "game_started", gameId: secondGameId },
    ]);
  });

  it("validates room limits on creation and attributes room_created", async () => {
    const { t, host, hostId } = await setupLobby();
    await t.run((ctx) =>
      ctx.db.patch(hostId, { onboardingCompleted: true, isAnonymous: false }),
    );
    const create = (settings: { maxPlayers?: number; roundsPerGame?: number }) =>
      host.mutation(api.rooms.create.createRoom, {
        name: "Room",
        settings,
        attribution: { anonId: ANON_ID, source: "recap" },
      });

    for (const invalid of [
      { maxPlayers: 1 },
      { maxPlayers: 13 },
      { maxPlayers: 4.5 },
      { roundsPerGame: 0 },
      { roundsPerGame: 11 },
      { roundsPerGame: Number.NaN },
    ]) {
      await expect(create(invalid)).rejects.toThrow(/must be between/);
    }

    const { roomId } = await create({});
    const room = await t.run((ctx) => ctx.db.get(roomId));
    expect(room?.settings.roundsPerGame).toBe(3);
    await create({ maxPlayers: 12, roundsPerGame: 10 });
    expect((await listEvents(t))[0]).toMatchObject({
      name: "room_created",
      anonId: ANON_ID,
      source: "recap",
      roomId,
      isInternal: false,
    });
  });

  it("stores client events, drops malformed anon ids and rejects server event names", async () => {
    const t = convexTest(schema);
    const track = (anonId: string, isInternal?: boolean) =>
      t.mutation(api.analytics.trackEvent, {
        name: "landing_viewed",
        attribution: { anonId, source: "tiktok" },
        isInternal,
      });

    await track(ANON_ID);
    await track(ANON_ID, true);
    await track("<script>");
    expect(await listEvents(t)).toMatchObject([
      { name: "landing_viewed", source: "tiktok", isInternal: false },
      { isInternal: true },
    ]);
    await expect(
      t.mutation(api.analytics.trackEvent, {
        // @ts-expect-error server-only event name
        name: "purchase",
        attribution: { anonId: ANON_ID },
      }),
    ).rejects.toThrow();
  });

  it("marks events in rooms hosted by allowlisted accounts as internal", async () => {
    vi.stubEnv("INTERNAL_ANALYTICS_EMAILS", "@example.com");
    const { t, host, hostId, roomId } = await setupLobby();
    await t.run((ctx) => ctx.db.patch(hostId, { email: "Dev@Example.com" }));
    await host.mutation(api.game.startGame, { roomId });
    expect((await listEvents(t))[0].isInternal).toBe(true);
    expect(isInternalEmail("a@example.com.evil", "@example.com")).toBe(false);
  });

  it("bounds client-supplied props", () => {
    const props = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`k${i}`, "x".repeat(500)]),
    );
    const clamped = clampEventProps(props);
    expect(Object.keys(clamped)).toHaveLength(10);
    expect(String(clamped.k0)).toHaveLength(200);
  });
});
