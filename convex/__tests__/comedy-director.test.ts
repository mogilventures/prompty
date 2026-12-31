// @vitest-environment node
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  funnyArtifactCards,
  questionCardData,
  retiredFunnyCardTexts,
} from "../admin";
import { directComedyPrompt } from "../generate/comedyDirector";
import { createEnhancedPrompt } from "../generate/lib";
import {
  buildDeadpanFallbackPrompt,
  COMEDY_LENSES,
  inferArtifactStyle,
} from "../lib/comedyLens";
import { moderatePromptText } from "../lib/moderation";
import schema from "../schema";

const STOCK_ART_TERMS =
  /watercolor|masterpiece|minimalist|anime|stunning|whimsical|digital art|concept art|high quality/i;
const CHAT_URL = "https://api.openai.com/v1/chat/completions";
const QUESTION = "Security camera footage of";
const ANSWER = "a goose filing a complaint with HR";

const REQUEST = {
  questionText: QUESTION,
  userPrompt: ANSWER,
  lens: "auto",
  workSafeStrict: false,
} as const;

function stubChat(respond: (init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(
    async (_url: string | URL | Request, init?: RequestInit) => respond(init),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function chatReply(message: { content: string | null; refusal?: string }) {
  return Response.json({ choices: [{ index: 0, message }] });
}

function sentBody(fetchMock: ReturnType<typeof stubChat>) {
  return JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
}

describe("deadpan artifact fallback", () => {
  it("offers seven lenses that each keep the player's joke and their own format", () => {
    expect(COMEDY_LENSES.map(({ id }) => id)).toEqual([
      "auto",
      "ring_cam",
      "flash_90s",
      "local_news",
      "wikihow",
      "courtroom",
      "museum_oil",
    ]);

    for (const { id, direction } of COMEDY_LENSES) {
      const prompt = buildDeadpanFallbackPrompt(QUESTION, ANSWER, id);
      expect(prompt).toContain(`${QUESTION} ${ANSWER}.`);
      expect(prompt).toContain(direction ?? inferArtifactStyle(QUESTION));
    }
    expect(buildDeadpanFallbackPrompt(QUESTION, ANSWER)).toBe(
      buildDeadpanFallbackPrompt(QUESTION, ANSWER, "auto"),
    );
  });

  it("never produces stock-art styling or a work-safe violation for any card and lens", () => {
    for (const { text } of questionCardData) {
      for (const { id } of COMEDY_LENSES) {
        const prompt = createEnhancedPrompt(text, ANSWER, id);
        expect(prompt.replace(text, "")).not.toMatch(STOCK_ART_TERMS);
        expect(
          moderatePromptText(prompt, { workSafeStrict: true }).allowed,
          prompt,
        ).toBe(true);
      }
    }
  });

  it.each([
    ["A DMV license photo taken right after", /DMV license photo/],
    ["Security camera footage of", /security camera still/],
    ["Ring doorbell footage at 3:14 AM showing", /security camera still/],
    ["A 1-star Yelp review photo of", /Yelp/],
    ["Breaking news live coverage of", /chyron/],
    ["A dramatic courtroom sketch of", /courtroom artist sketch/],
    ["A police composite sketch of the suspect who", /composite sketch/],
    ["A Victorian oil painting of", /oil painting/],
    ["A museum plaque trying to explain", /legible lettering/],
    ["A terribly unhelpful IKEA instruction manual for", /IKEA/],
    ["A WikiHow diagram titled 'How to politely handle'", /WikiHow/],
    ["A 1994 Sears family portrait ruined by", /studio portrait/],
    ["A Zillow listing photo that explains why the house is $12,000:", /Zillow/],
    ["A Craigslist 'Free Curb Alert' photo of", /Craigslist/],
    ["A passive-aggressive neighborhood sign warning about", /weathered sign/],
    ["A terrible tattoo someone got to celebrate", /tattoo/],
    ["An overly enthusiastic infomercial demonstrating", /infomercial/],
    ["The cover of a suspiciously cheap self-help book called", /legible title/],
    ["A medieval tapestry depicting the legend of", /tapestry/],
    ["An overly serious documentary still about", /documentary film still/],
    ["The world's worst stock photo for", /stock photo/],
    ["A wedding photographer accidentally capturing", /wedding photographer/],
    ["Design a creature that", /harsh direct flash/],
    ["A pigeon with way too much confidence", /harsh direct flash/],
  ])("matches the artifact named by %j", (question, style) => {
    expect(inferArtifactStyle(question)).toMatch(style);
  });
});

describe("directComedyPrompt", () => {
  const warn = vi.spyOn(console, "warn");

  beforeEach(() => {
    warn.mockReset().mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-openai-key");
    vi.stubEnv("ENABLE_COMEDY_DIRECTOR", "");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function expectFallback(result: unknown, reason: string) {
    expect(result).toEqual({
      prompt: buildDeadpanFallbackPrompt(QUESTION, ANSWER),
      directed: false,
    });
    expect(warn.mock.calls).toEqual([
      ["[comedyDirector] Using fallback prompt", { reason }],
    ]);
  }

  it("returns the cleaned scene and sends player text only as data", async () => {
    const fetchMock = stubChat(() =>
      chatReply({ content: ' "A goose files an HR complaint\n under a dead ceiling light." ' }),
    );

    expect(await directComedyPrompt({ ...REQUEST, lens: "courtroom" })).toEqual({
      prompt: "A goose files an HR complaint under a dead ceiling light.",
      directed: true,
    });

    expect(String(fetchMock.mock.calls[0][0])).toBe(CHAT_URL);
    const body = sentBody(fetchMock);
    expect(body).toMatchObject({
      model: "gpt-4o-mini",
      max_tokens: 170,
      temperature: 0.7,
    });
    const [system, user] = body.messages;
    expect(system.content).toContain("courtroom artist sketch");
    expect(system.content).not.toContain(ANSWER);
    expect(system.content).not.toContain("strictly PG");
    expect(JSON.parse(user.content)).toEqual({ card: QUESTION, answer: ANSWER });
  });

  it("asks for PG output in work-safe rooms", async () => {
    const fetchMock = stubChat(() => chatReply({ content: "A goose at a desk." }));
    await directComedyPrompt({ ...REQUEST, workSafeStrict: true });
    expect(sentBody(fetchMock).messages[0].content).toContain("strictly PG");
  });

  it("clamps a rambling scene to 450 characters on a word boundary", async () => {
    stubChat(() => chatReply({ content: "goose ".repeat(120) }));
    const { prompt } = await directComedyPrompt(REQUEST);
    expect(prompt.length).toBeLessThanOrEqual(450);
    expect(prompt).toMatch(/goose$/);
  });

  it.each([
    ["OPENAI_API_KEY", ""],
    ["ENABLE_COMEDY_DIRECTOR", "false"],
  ])("skips the model when %s is %j", async (name, value) => {
    vi.stubEnv(name, value);
    const fetchMock = stubChat(() => chatReply({ content: "unused" }));

    expect(await directComedyPrompt(REQUEST)).toEqual({
      prompt: buildDeadpanFallbackPrompt(QUESTION, ANSWER),
      directed: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["request", () => new Promise<void>(() => {})],
    ["response body", () => Promise.resolve()],
  ])("falls back after 3.5s when the %s stalls", async (_stage, headersArrive) => {
    vi.useFakeTimers();
    stubChat(async (init) => {
      const { signal } = init!;
      const body = new ReadableStream({
        start: (controller) =>
          signal!.addEventListener("abort", () => controller.error(signal!.reason)),
      });
      await Promise.race([
        headersArrive(),
        new Promise((_, reject) =>
          signal!.addEventListener("abort", () => reject(signal!.reason)),
        ),
      ]);
      return new Response(body, { headers: { "Content-Type": "application/json" } });
    });

    let settled = false;
    const pending = directComedyPrompt(REQUEST).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(3_499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expectFallback(await pending, "timeout");
  });

  it("falls back when the round deadline has already passed", async () => {
    stubChat(() => chatReply({ content: "too late" }));
    expectFallback(
      await directComedyPrompt({ ...REQUEST, signal: AbortSignal.abort() }),
      "aborted",
    );
  });

  it("does not retry a failed request or log its details", async () => {
    const fetchMock = stubChat(() =>
      Response.json({ error: { message: `leaked ${ANSWER}` } }, { status: 500 }),
    );
    expectFallback(await directComedyPrompt(REQUEST), "request_failed");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    [{ content: "   " }, "empty_response"],
    [{ content: null }, "empty_response"],
    [{ content: null, refusal: "No." }, "refused"],
    [{ content: "I'm sorry, but I can't help with that." }, "refused"],
    [{ content: "A nude goose at the office" }, "moderation_rejected"],
  ])("falls back on %j", async (message, reason) => {
    stubChat(() => chatReply(message));
    expectFallback(await directComedyPrompt(REQUEST), reason);
  });

  it("applies the work-safe filter to the model's output only in work-safe rooms", async () => {
    const content = "A goose files a complaint beside a sign reading DAMN PRINTER.";
    stubChat(() => chatReply({ content }));

    expect(await directComedyPrompt(REQUEST)).toEqual({ prompt: content, directed: true });
    expectFallback(
      await directComedyPrompt({ ...REQUEST, workSafeStrict: true }),
      "moderation_rejected",
    );
  });
});

describe("comedy lens and deck persistence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function asUser(t: ReturnType<typeof convexTest>, userId: Id<"users">) {
    return t.withIdentity({ subject: `${userId}|test_session` });
  }

  it("stores the submitted lens and forwards it to generation", async () => {
    const t = convexTest(schema);
    const { roomId, userIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 2 },
    );
    const roundId = await t.run(async (ctx) => {
      const questionCardId = await ctx.db.insert("questionCards", {
        text: QUESTION,
        isActive: true,
      });
      await ctx.db.patch(roomId, { status: "playing", currentRound: 1 });
      return await ctx.db.insert("rounds", {
        roomId,
        roundNumber: 1,
        questionCardId,
        status: "prompt",
        startedAt: Date.now(),
      });
    });
    const player = asUser(t, userIds[0]);
    const storedLenses = async () =>
      (await t.query(internal.game.getPromptsForRound, { roundId })).map(
        ({ lens }) => lens,
      );

    await player.mutation(api.game.submitPrompt, {
      roomId,
      prompt: ANSWER,
      lens: "ring_cam",
    });
    expect(await storedLenses()).toEqual(["ring_cam"]);

    await player.mutation(api.game.submitPrompt, {
      roomId,
      prompt: ANSWER,
      lens: "wikihow",
    });
    expect(await storedLenses()).toEqual(["wikihow"]);

    await player.mutation(api.game.submitPrompt, { roomId, prompt: ANSWER });
    expect(await storedLenses()).toEqual([undefined]);
  });

  it("retires the six weak cards and adds the six artifact cards exactly once", async () => {
    const t = convexTest(schema);
    const unrelatedId = await t.run(async (ctx) => {
      for (const text of retiredFunnyCardTexts) {
        await ctx.db.insert("questionCards", { text, category: "funny", isActive: true });
      }
      return await ctx.db.insert("questionCards", {
        text: "Security camera footage of",
        category: "funny",
        isActive: true,
      });
    });

    expect(await t.mutation(internal.admin.syncFunnyCards, {})).toEqual({
      deactivated: 6,
      inserted: 6,
    });
    expect(await t.mutation(internal.admin.syncFunnyCards, {})).toEqual({
      deactivated: 0,
      inserted: 0,
    });

    const cards = await t.run((ctx) => ctx.db.query("questionCards").collect());
    const textsWhere = (isActive: boolean) =>
      cards.filter((card) => card.isActive === isActive).map((card) => card.text);
    expect(textsWhere(false)).toEqual([...retiredFunnyCardTexts]);
    expect(textsWhere(true)).toEqual([
      "Security camera footage of",
      ...funnyArtifactCards.map((card) => card.text),
    ]);
    expect(cards.find((card) => card._id === unrelatedId)?.isActive).toBe(true);
    expect(questionCardData.filter((card) => card.category === "funny")).toHaveLength(36);
    expect(questionCardData).toHaveLength(216);
  });

  it("defaults new rooms to the comedy packs and keeps All Mix selectable", async () => {
    const t = convexTest(schema);
    const [hostId, guestId] = await t.run(async (ctx) => [
      await ctx.db.insert("users", {
        email: "host@example.com",
        displayName: "Host",
        onboardingCompleted: true,
      }),
      await ctx.db.insert("users", { isAnonymous: true }),
    ]);
    const host = asUser(t, hostId);
    const categoriesOf = async (created: Promise<{ roomId: Id<"rooms"> }>) => {
      const { roomId } = await created;
      return (await t.run((ctx) => ctx.db.get(roomId)))?.settings.categories;
    };
    const { createRoom, createSoloRoom, createGuestMultiplayerRoom } = api.rooms.create;
    const comedy = ["funny", "absurd"];

    expect(await categoriesOf(host.mutation(createRoom, { name: "Party" }))).toEqual(comedy);
    expect(
      await categoriesOf(host.mutation(createSoloRoom, { autoStart: false })),
    ).toEqual(comedy);
    expect(
      await categoriesOf(asUser(t, guestId).mutation(createGuestMultiplayerRoom, {})),
    ).toEqual(comedy);
    expect(
      await categoriesOf(
        host.mutation(createRoom, { name: "Mix", settings: { categories: [] } }),
      ),
    ).toEqual([]);
  });
});
