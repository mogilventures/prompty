import { convexTest, type TestConvex } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import {
  MAX_LINE_LENGTH,
  ROAST_BANKS,
  SAFE_NO_WINNER_LINE,
  SAFE_ROAST_LINE,
  finalizeRoastLine,
} from "../lib/roast";

const LONG_NAMES = Array.from({ length: 8 }, (_, i) => `Abcdefghijklmnopqrs${i}`);

describe("roast line safety", () => {
  it("keeps an 8-way tie with 20-character names within the limit", () => {
    const line = finalizeRoastLine(
      "It's a tie! {winner}, you'll have to share the glory and the shame.",
      LONG_NAMES
    );
    expect(line.length).toBeLessThanOrEqual(MAX_LINE_LENGTH);
    expect(line).toMatch(/Abcdefghijklmnopqrs0, .*, and \d others, you'll have/);
  });

  it("caps long templates without splitting a surrogate pair", () => {
    const line = finalizeRoastLine(`${"a".repeat(MAX_LINE_LENGTH - 1)}🎉 and more`, []);
    expect(line).toBe("a".repeat(MAX_LINE_LENGTH - 1));
  });

  it.each([
    "fuck",
    "F.U.C.K",
    "f u c k",
    "sh1t",
    "BigDick",
    "xx_ass_xx",
    "dick69",
    "ｆｕｃｋ",
    "nigger",
    "Hitler",
    "p0rn",
    "kys",
    "www.scam.example",
  ])("replaces a line carrying the player name %s", (name) => {
    expect(finalizeRoastLine("{winner} takes it!", [name])).toBe(SAFE_ROAST_LINE);
  });

  it.each(["Cassandra", "Dickson", "Peacock", "Grace", "Titan", "Analise", "Sussex Sam"])(
    "keeps the ordinary name %s",
    (name) => {
      expect(finalizeRoastLine("{winner} takes it!", [name])).toBe(`${name} takes it!`);
    }
  );

  it.each([[[]], [[""]], [["  ", ""]]])(
    "never leaves a blank winner for the names %j",
    (names) => {
      expect(finalizeRoastLine("Congratulations {winner}, you win!", names)).toBe(
        SAFE_NO_WINNER_LINE
      );
    }
  );

  it("drops blank names from a tie", () => {
    expect(finalizeRoastLine("{winner} takes it!", ["", "Alice"])).toBe("Alice takes it!");
  });

  it("passes every curated fallback line", () => {
    for (const line of ROAST_BANKS) {
      expect(finalizeRoastLine(line, ["Alice", "Bob"])).not.toBe(SAFE_ROAST_LINE);
    }
  });
});

type Harness = TestConvex<typeof schema>;

async function seedResults(t: Harness) {
  const { roomId, playerIds } = await t.mutation(
    internal.__tests__.fixtures.createTestRoom,
    { playerCount: 2 }
  );
  return t.run(async (ctx) => {
    const questionCardId = await ctx.db.insert("questionCards", {
      text: "Worst pet for an astronaut",
      isActive: true,
    });
    const roundId = await ctx.db.insert("rounds", {
      roomId,
      roundNumber: 1,
      questionCardId,
      status: "results",
      startedAt: Date.now(),
    });
    const promptId = await ctx.db.insert("prompts", {
      roundId,
      playerId: playerIds[1],
      text: "a goldfish",
      submittedAt: Date.now(),
    });
    const imageId = await ctx.db.insert("generatedImages", {
      promptId,
      imageUrl: "https://example.com/0.webp",
      generatedAt: Date.now(),
    });
    await ctx.db.insert("votes", {
      roundId,
      voterId: playerIds[0],
      imageId,
      submittedAt: Date.now(),
    });
    return roundId;
  });
}

function jsonResponse(body: BodyInit) {
  return new Response(body, { headers: { "content-type": "application/json" } });
}

function geminiReply(text: string) {
  return jsonResponse(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
}

describe("roast LLM requests", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    for (const key of [
      "OPENAI_API_KEY",
      "GOOGLE_AI_API_KEY",
      "GEMINI_API_KEY",
      "GOOGLE_GENAI_API_KEY",
    ]) {
      vi.stubEnv(key, "");
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const lines = async (t: Harness, roundId: Id<"rounds">) =>
    (await t.run((ctx) => ctx.db.get(roundId)))!.roastLines!.map((entry) => entry.line);

  it("caps Gemini output tokens and replaces unsafe model output", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetch = vi.fn(async (_url: unknown, _init: RequestInit) =>
      geminiReply('{"winner":"Holy shit, {winner} did that."}')
    );
    vi.stubGlobal("fetch", fetch);
    const t = convexTest(schema);
    const roundId = await seedResults(t);

    await t.action(internal.generate.roast.generateRoast, { roundId });

    const [intro, winner] = await lines(t, roundId);
    expect(ROAST_BANKS).toContain(intro);
    expect(winner).toBe(SAFE_ROAST_LINE);
    expect(JSON.parse(String(fetch.mock.calls[0][1].body)).generationConfig.maxOutputTokens).toBe(
      200
    );
  });

  it.each(["OPENAI_API_KEY", "GEMINI_API_KEY"])(
    "aborts a response body that never finishes (%s)",
    async (key) => {
      vi.stubEnv(key, "test-key");
      vi.stubEnv("ENABLE_VOICE_HOST_TTS", "false");
      const fetch = vi.fn(async (_url: unknown, init: RequestInit) =>
        jsonResponse(
          new ReadableStream({
            start(controller) {
              init.signal!.addEventListener("abort", () =>
                controller.error(new DOMException("aborted", "AbortError"))
              );
            },
          })
        )
      );
      vi.stubGlobal("fetch", fetch);
      const t = convexTest(schema);
      const roundId = await seedResults(t);

      let done = false;
      const action = t
        .action(internal.generate.roast.generateRoast, { roundId })
        .then(() => (done = true));
      await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(5000);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1500);
      await action;

      const [, winner] = await lines(t, roundId);
      expect(winner).toContain("TestPlayer2");
    }
  );

  it("aborts a speech body that never finishes after 8 seconds and keeps the text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const fetch = vi.fn(async (url: unknown, init: RequestInit) =>
      String(url).endsWith("/audio/speech")
        ? new Response(
            new ReadableStream({
              start(controller) {
                init.signal!.addEventListener("abort", () =>
                  controller.error(new DOMException("aborted", "AbortError"))
                );
              },
            })
          )
        : jsonResponse(
            JSON.stringify({
              choices: [{ message: { content: '{"winner":"{winner} won."}' } }],
            })
          )
    );
    vi.stubGlobal("fetch", fetch);
    const t = convexTest(schema);
    const roundId = await seedResults(t);

    let done = false;
    const action = t
      .action(internal.generate.roast.generateRoast, { roundId })
      .then(() => (done = true));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(7000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1500);
    await action;

    const [intro, winner] = await lines(t, roundId);
    expect(ROAST_BANKS).toContain(intro);
    expect(winner).toBe("TestPlayer2 won.");
    expect((await t.run((ctx) => ctx.db.get(roundId)))!.roastAudioStorageId).toBeUndefined();
    expect(warn.mock.calls).toEqual([
      ["[roast] TTS failed, using browser voice", { reason: "timeout" }],
    ]);
    warn.mockRestore();
  });
});
