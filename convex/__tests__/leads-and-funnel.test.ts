import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { EventProps } from "../lib/events";
import schema from "../schema";

const resend = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
  },
}));

type Harness = TestConvex<typeof schema>;

const NOW = new Date("2026-06-15T12:00:00.000Z").getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

const LEAD = {
  kind: "corporate_event" as const,
  name: "Jordan Kim",
  email: "jordan@acme.com",
  companyOrOccasion: "Acme Offsite",
  groupSize: 40,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resend.send.mockReset();
  resend.send.mockResolvedValue({ data: { id: "email_1" }, error: null });
  vi.stubEnv("AUTH_RESEND_KEY", "test-key");
  vi.stubEnv("EVENT_INQUIRY_NOTIFY_EMAIL", "");
  vi.stubEnv("INTERNAL_ANALYTICS_EMAILS", "@internal.test");
  vi.stubEnv("ENABLE_E2E_ENDPOINTS", "");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("lead email alerts", () => {
  const insertInquiry = (t: Harness) =>
    t.run((ctx) => ctx.db.insert("eventInquiries", { ...LEAD, createdAt: NOW }));

  it("emails the default inbox after a lead is saved", async () => {
    const t = convexTest(schema);

    const { inquiryId } = await t.mutation(api.events.submitEventInquiry, LEAD);
    expect(resend.send).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(inquiryId))).toMatchObject(LEAD);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(resend.send).toHaveBeenCalledOnce();
    expect(resend.send.mock.calls[0][0]).toMatchObject({
      from: "prompty <hello@prompty.games>",
      to: ["noah@mogil.io"],
      replyTo: LEAD.email,
    });
    expect(resend.send.mock.calls[0][0].text).toContain("Company / occasion: Acme Offsite");
  });

  it("keeps the lead when the email fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    resend.send.mockRejectedValue(new Error("network down"));
    const t = convexTest(schema);

    const { inquiryId } = await t.mutation(api.events.submitEventInquiry, LEAD);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(resend.send).toHaveBeenCalledOnce();
    expect(await t.run((ctx) => ctx.db.get(inquiryId))).not.toBeNull();
  });

  it("saves every lead but stops emailing after 25 in a rolling 24 hours", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = convexTest(schema);
    const submit = (index: number) =>
      t.mutation(api.events.submitEventInquiry, { ...LEAD, email: `lead${index}@example.com` });
    const scheduledEmails = async () =>
      (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((job) =>
        job.name.includes("sendEventInquiryNotification")
      ).length;

    for (let index = 1; index <= 25; index++) await submit(index);
    expect(await scheduledEmails()).toBe(25);
    expect(warn).not.toHaveBeenCalled();

    const { inquiryId } = await submit(26);

    expect(await t.run((ctx) => ctx.db.get(inquiryId))).toMatchObject({
      email: "lead26@example.com",
    });
    expect(await scheduledEmails()).toBe(25);
    expect(warn.mock.calls).toEqual([
      ["[events:lead_email_suppressed]", { inquiryId, reason: "daily_cap", cap: 25 }],
    ]);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(resend.send).toHaveBeenCalledTimes(25);

    vi.setSystemTime(NOW + DAY_MS + 60_000);
    await submit(27);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(resend.send).toHaveBeenCalledTimes(26);
  });

  it("strips control characters from the subject", async () => {
    const t = convexTest(schema);
    const inquiryId = await insertInquiry(t);

    await t.action(internal.notifications.sendEventInquiryNotification, {
      inquiryId,
      ...LEAD,
      companyOrOccasion: "Acme\r\nBcc: x@evil.test\u0000\u007f Offsite",
    });

    expect(resend.send.mock.calls[0][0].subject).toBe(
      "New lead: Corporate event — Acme Bcc: x@evil.test Offsite"
    );
  });

  it("stores names and companies without control characters", async () => {
    const t = convexTest(schema);
    const { inquiryId } = await t.mutation(api.events.submitEventInquiry, {
      ...LEAD,
      name: "Jordan\u0000 Kim",
      companyOrOccasion: "Acme\r\n\u007fOffsite",
    });
    expect(await t.run((ctx) => ctx.db.get(inquiryId))).toMatchObject({
      name: "Jordan Kim",
      companyOrOccasion: "Acme Offsite",
    });
  });

  it.each(["first.last+tag@sub.example.co.uk", "a_b%c@example.xn--p1ai"])(
    "replies to the ordinary address %s",
    async (email) => {
      const t = convexTest(schema);
      const inquiryId = await insertInquiry(t);
      await t.action(internal.notifications.sendEventInquiryNotification, {
        inquiryId,
        ...LEAD,
        email,
      });
      expect(resend.send.mock.calls[0][0].replyTo).toBe(email);
    }
  );

  it.each([
    "a@example.com,b@example.com",
    "<a@example.com>",
    '"a"@example.com',
    "a'b@example.com",
    "a\u0000@example.com",
    "a@example.com\n",
    "a..b@example.com",
    "a@-example.com",
    "a@example..com",
  ])("still sends the alert without replyTo for %j", async (email) => {
    const t = convexTest(schema);
    const inquiryId = await insertInquiry(t);

    expect(
      await t.action(internal.notifications.sendEventInquiryNotification, {
        inquiryId,
        ...LEAD,
        email,
      })
    ).toEqual({ sent: true });
    const message = resend.send.mock.calls[0][0];
    expect(message).not.toHaveProperty("replyTo");
    expect(message.text).not.toContain("Reply to this email");
    expect(message.html).not.toContain("Reply to this email");
  });

  it("escapes every user-supplied field and honours the inbox override", async () => {
    vi.stubEnv("EVENT_INQUIRY_NOTIFY_EMAIL", " leads@example.com ");
    const t = convexTest(schema);
    const inquiryId = await insertInquiry(t);
    const hostile = (field: string) => `<img src="${field}" onerror='x'>&`;

    const result = await t.action(internal.notifications.sendEventInquiryNotification, {
      inquiryId,
      kind: "venue_partner",
      name: hostile("name"),
      email: hostile("email"),
      companyOrOccasion: hostile("company"),
      eventDate: hostile("date"),
      groupSize: 12,
      notes: hostile("notes"),
    });

    expect(result).toEqual({ sent: true });
    const { to, html, text } = resend.send.mock.calls[0][0];
    expect(to).toEqual(["leads@example.com"]);
    expect(html).not.toContain("<img");
    for (const field of ["name", "email", "company", "date", "notes"]) {
      expect(html).toContain(
        `&lt;img src=&quot;${field}&quot; onerror=&#39;x&#39;&gt;&amp;`
      );
      expect(text).toContain(hostile(field));
    }
  });

  it.each([
    ["the key is unset", "missing_api_key", () => vi.stubEnv("AUTH_RESEND_KEY", "")],
    [
      "Resend returns an error",
      "validation_error",
      () =>
        resend.send.mockResolvedValue({
          data: null,
          error: { name: "validation_error", message: "bad address jordan@acme.com" },
        }),
    ],
    [
      "the request throws",
      "request_failed",
      () => resend.send.mockRejectedValue(new Error("jordan@acme.com")),
    ],
  ])("reports failure without throwing or logging the lead when %s", async (_name, reason, arrange) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    arrange();
    const t = convexTest(schema);
    const inquiryId = await insertInquiry(t);

    expect(
      await t.action(internal.notifications.sendEventInquiryNotification, { inquiryId, ...LEAD })
    ).toEqual({ sent: false, reason });
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("jordan");
  });
});

describe("daily funnel", () => {
  const addUser = (t: Harness, email?: string) =>
    t.run((ctx) => ctx.db.insert("users", { displayName: "Host", email }));

  const addRoom = (t: Harness, hostId: Id<"users">, isSolo = false) =>
    t.run((ctx) =>
      ctx.db.insert("rooms", {
        code: "ABC123",
        name: "Room",
        hostId,
        status: "finished",
        settings: {
          maxPlayers: 8,
          roundsPerGame: 3,
          timePerRound: 60,
          isPrivate: true,
          allowLateJoin: true,
        },
        ...(isSolo ? { isSolo } : {}),
        createdAt: NOW,
      })
    );

  const addEvents = (
    t: Harness,
    name: string,
    count: number,
    fields: {
      userId?: Id<"users">;
      roomId?: Id<"rooms">;
      isInternal?: boolean;
      props?: EventProps;
      createdAt?: number;
    } = {}
  ) =>
    t.run(async (ctx) => {
      for (let i = 0; i < count; i++) {
        await ctx.db.insert("events", {
          name,
          anonId: "anon-test",
          isInternal: false,
          createdAt: NOW - 1000,
          ...fields,
        });
      }
    });

  const addImages = (
    t: Harness,
    hostUserId: Id<"users">,
    roomId: Id<"rooms">,
    count: number,
    status: "succeeded" | "failed" | "reserved" | "quota_blocked",
    estimatedCostUsd: number,
    { cacheHit = false, createdAt = NOW - 1000 } = {}
  ) =>
    t.run(async (ctx) => {
      const questionCardId = await ctx.db.insert("questionCards", { text: "Q", isActive: true });
      const roundId = await ctx.db.insert("rounds", {
        roomId,
        roundNumber: 1,
        questionCardId,
        status: "complete",
        startedAt: NOW,
      });
      for (let i = 0; i < count; i++) {
        await ctx.db.insert("generationLedger", {
          dayKey: "2026-06-15",
          hostUserId,
          roomId,
          roundId,
          provider: "fal",
          model: "fal/flux-schnell",
          estimatedCostUsd,
          cacheHit,
          status,
          createdAt,
        });
      }
    });

  const readFunnel = (t: Harness, days?: number) =>
    t.query(internal.analytics.getDailyFunnel, { days });

  it("returns zeros instead of dividing by zero", async () => {
    const funnel = await readFunnel(convexTest(schema));
    expect(funnel).toMatchObject({
      windowDays: 7,
      fromTimestamp: NOW - 7 * DAY_MS,
      toTimestamp: NOW,
      weeklyActivatedGroups: 0,
      rates: { completionRate: 0, rematchRate: 0, landingToHostIntentRate: 0 },
      imageEconomics: { failureRate: 0, avgCostPerGameUsd: 0 },
      leadInquiriesCount: 0,
    });
  });

  it.each([
    [0, 1],
    [-5, 1],
    [2.9, 2],
    [30, 30],
    [365, 30],
    [NaN, 7],
    [Infinity, 7],
  ])("clamps days %s to %s", async (days, windowDays) => {
    expect(await readFunnel(convexTest(schema), days)).toMatchObject({
      windowDays,
      fromTimestamp: NOW - windowDays * DAY_MS,
    });
  });

  it("counts every funnel stage, excluding internal and out-of-window events", async () => {
    const t = convexTest(schema);
    const stages = [
      ["landing_viewed", 8],
      ["host_intent", 2],
      ["room_created", 3],
      ["game_started", 4],
      ["round_completed", 7],
      ["game_completed", 2],
      ["rematch_started", 1],
      ["quota_blocked", 5],
      ["paywall_seen", 6],
      ["checkout_started", 9],
      ["purchase", 10],
      ["invite_shared", 11],
      ["recap_viewed", 12],
    ] as const;
    for (const [name, count] of stages) {
      await addEvents(t, name, count);
      await addEvents(t, name, 1, { isInternal: true });
      await addEvents(t, name, 1, { createdAt: NOW - 8 * DAY_MS });
    }

    const funnel = await readFunnel(t);

    expect(funnel.funnelCounts).toEqual({
      landingViewed: 8,
      hostIntent: 2,
      roomCreated: 3,
      gameStarted: 4,
      roundCompleted: 7,
      gameCompleted: 2,
      rematchStarted: 1,
      quotaBlocked: 5,
      paywallSeen: 6,
      checkoutStarted: 9,
      purchase: 10,
      inviteShared: 11,
      recapViewed: 12,
    });
    expect(funnel.rates).toEqual({
      completionRate: 0.5,
      rematchRate: 0.5,
      landingToHostIntentRate: 0.25,
    });
    expect((await readFunnel(t, 10)).funnelCounts.landingViewed).toBe(9);
  });

  it("counts each activated host once and keeps solo and small games out", async () => {
    const t = convexTest(schema);
    const complete = async (
      hostId: Id<"users">,
      playerCount: number,
      { isSolo = false, isInternal = false, times = 1 } = {}
    ) =>
      addEvents(t, "game_completed", times, {
        userId: hostId,
        roomId: await addRoom(t, hostId, isSolo),
        isInternal,
        props: { playerCount },
      });

    const regular = await addUser(t);
    await complete(regular, 3, { times: 2 });
    await complete(regular, 5);
    await complete(await addUser(t), 4);
    await complete(await addUser(t), 2);
    await complete(await addUser(t), 4, { isSolo: true, times: 2 });
    await complete(await addUser(t), 6, { isInternal: true });

    expect(await readFunnel(t)).toMatchObject({
      weeklyActivatedGroups: 2,
      soloGamesCompleted: 2,
      funnelCounts: { gameCompleted: 7 },
    });
  });

  it("computes image economics without internal hosts or old rows", async () => {
    const t = convexTest(schema);
    const host = await addUser(t, "host@example.com");
    const roomId = await addRoom(t, host);
    const internalHost = await addUser(t, "dev@internal.test");
    const internalRoomId = await addRoom(t, internalHost);
    await addEvents(t, "game_started", 2);
    await addImages(t, host, roomId, 6, "succeeded", 0.01);
    await addImages(t, host, roomId, 2, "succeeded", 0, { cacheHit: true });
    await addImages(t, host, roomId, 2, "failed", 0.02);
    await addImages(t, host, roomId, 3, "quota_blocked", 0);
    await addImages(t, host, roomId, 1, "reserved", 0);
    await addImages(t, host, roomId, 5, "succeeded", 1, { createdAt: NOW - 8 * DAY_MS });
    await addImages(t, internalHost, internalRoomId, 5, "succeeded", 1);

    const { imageEconomics } = await readFunnel(t);

    expect(imageEconomics).toMatchObject({
      totalSucceeded: 8,
      totalFailed: 2,
      cacheHits: 2,
      failureRate: 0.2,
    });
    expect(imageEconomics.totalEstimatedCostUsd).toBeCloseTo(0.1);
    expect(imageEconomics.avgCostPerGameUsd).toBeCloseTo(0.05);
  });

  it("counts external leads inside the window", async () => {
    const t = convexTest(schema);
    await t.run(async (ctx) => {
      await ctx.db.insert("eventInquiries", { ...LEAD, createdAt: NOW - DAY_MS });
      await ctx.db.insert("eventInquiries", { ...LEAD, createdAt: NOW - 8 * DAY_MS });
      await ctx.db.insert("eventInquiries", {
        ...LEAD,
        email: "dev@internal.test",
        createdAt: NOW - DAY_MS,
      });
    });
    expect((await readFunnel(t)).leadInquiriesCount).toBe(1);
  });
});
