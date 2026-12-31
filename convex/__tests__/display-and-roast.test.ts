import { convexTest, type TestConvex } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { ROAST_BANKS, SAFE_ROAST_LINE } from "../lib/roast";

const llm = vi.hoisted(() => ({ create: vi.fn(), speak: vi.fn() }));

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: llm.create } };
    audio = { speech: { create: llm.speak } };
  },
}));

type Harness = TestConvex<typeof schema>;

function asUser(t: Harness, userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|test_session` });
}

async function seedGame(
  t: Harness,
  status: "prompt" | "voting" | "results",
  playerCount = 3
) {
  const { roomId, roomCode, playerIds, userIds } = await t.mutation(
    internal.__tests__.fixtures.createTestRoom,
    { playerCount }
  );
  const seeded = await t.run(async (ctx) => {
    await ctx.db.patch(roomId, {
      status: "playing",
      currentRound: 1,
      startedAt: Date.now(),
      displayToken: "secret-token",
    });
    const questionCardId = await ctx.db.insert("questionCards", {
      text: "Worst pet for an astronaut",
      isActive: true,
    });
    const roundId = await ctx.db.insert("rounds", {
      roomId,
      roundNumber: 1,
      questionCardId,
      status,
      startedAt: Date.now() - 5_000,
      phaseEndTime: Date.now() + 40_000,
      roastLines: [{ kind: "intro", line: "not yet" }],
    });
    const imageIds: Id<"generatedImages">[] = [];
    for (const [index, playerId] of playerIds.entries()) {
      const promptId = await ctx.db.insert("prompts", {
        roundId,
        playerId,
        text: `answer ${index + 1}`,
        submittedAt: Date.now(),
      });
      imageIds.push(
        await ctx.db.insert("generatedImages", {
          promptId,
          imageUrl: `https://example.com/${index}.webp`,
          generatedAt: Date.now(),
        })
      );
    }
    return { roundId, imageIds };
  });
  return { roomId, roomCode, playerIds, userIds, ...seeded };
}

async function vote(
  t: Harness,
  roundId: Id<"rounds">,
  voterId: Id<"players">,
  imageId: Id<"generatedImages">
) {
  await t.run((ctx) =>
    ctx.db.insert("votes", { roundId, voterId, imageId, submittedAt: Date.now() })
  );
}

function shuffleImages(t: Harness, roundId: Id<"rounds">) {
  return t.run(async (ctx) => {
    const prompts = await ctx.db
      .query("prompts")
      .withIndex("by_round", (q) => q.eq("roundId", roundId))
      .collect();
    const imageIds: Id<"generatedImages">[] = [];
    for (const prompt of prompts.reverse()) {
      const image = await ctx.db
        .query("generatedImages")
        .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
        .unique();
      const { _id, _creationTime, ...fields } = image!;
      await ctx.db.delete(_id);
      imageIds.push(await ctx.db.insert("generatedImages", fields));
    }
    return imageIds;
  });
}

async function roastAndRead(t: Harness, roundId: Id<"rounds">) {
  await t.action(internal.generate.roast.generateRoast, { roundId });
  return (await t.run((ctx) => ctx.db.get(roundId)))!.roastLines!;
}

beforeEach(() => {
  vi.useFakeTimers();
  llm.create.mockReset();
  llm.speak.mockReset();
  llm.speak.mockImplementation(async () => new Response("mp3-bytes"));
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
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("display token", () => {
  it("is generated on room creation and required to read the display state", async () => {
    const t = convexTest(schema);
    const hostId = await t.run((ctx) =>
      ctx.db.insert("users", { displayName: "Host", onboardingCompleted: true })
    );
    const { roomId, code } = await asUser(t, hostId).mutation(api.rooms.create.createRoom, {
      name: "Party",
    });
    const token = (await t.run((ctx) => ctx.db.get(roomId)))!.displayToken!;
    expect(token).toMatch(/^[0-9a-f]{48}$/);

    const read = (args: { code: string; token: string }) =>
      t.query(api.rooms.display.getDisplayRoomState, args);
    expect(await read({ code, token: "" })).toBeNull();
    expect(await read({ code, token: "wrong" })).toBeNull();
    expect(await read({ code: "NOPE00", token })).toBeNull();

    const state = await read({ code: code.toLowerCase(), token });
    expect(state).toMatchObject({ code, joinPath: `/join/${code}`, status: "waiting", round: null });
    expect(JSON.stringify(state)).not.toContain(token);
  });

  it("lets only the host mint a token for an existing room", async () => {
    const t = convexTest(schema);
    const { roomId, roomCode, userIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 2 }
    );
    expect(
      await t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token: "" })
    ).toBeNull();
    await expect(t.mutation(api.rooms.display.ensureDisplayToken, { roomId })).rejects.toThrow(
      "Not authenticated"
    );
    await expect(
      asUser(t, userIds[1]).mutation(api.rooms.display.ensureDisplayToken, { roomId })
    ).rejects.toThrow("Only the host");

    const host = asUser(t, userIds[0]);
    const token = await host.mutation(api.rooms.display.ensureDisplayToken, { roomId });
    expect(await host.mutation(api.rooms.display.ensureDisplayToken, { roomId })).toBe(token);
  });
});

describe("display state secrecy", () => {
  it("hides submissions during the prompt phase", async () => {
    const t = convexTest(schema);
    const { roomCode } = await seedGame(t, "prompt");

    const state = await t.query(api.rooms.display.getDisplayRoomState, {
      code: roomCode,
      token: "secret-token",
    });

    expect(state?.round?.images).toEqual([]);
    expect(state?.round?.submittedCount).toBe(3);
    expect(JSON.stringify(state)).not.toContain("answer 1");
  });

  it("never exposes picks, authorship or commentary before results", async () => {
    const t = convexTest(schema);
    const { roomCode, roundId, playerIds, imageIds } = await seedGame(t, "voting");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    const read = () =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token: "secret-token" });
    const voting = await read();

    expect(voting?.round?.votedCount).toBe(1);
    expect(voting?.round?.voterCount).toBe(3);
    expect(voting?.round?.roastLines).toBeUndefined();
    expect(voting?.round?.images).toHaveLength(3);
    for (const image of voting!.round!.images) {
      expect(Object.keys(image).sort()).toEqual(["_id", "imageUrl", "promptText"]);
    }

    await t.run((ctx) => ctx.db.patch(roundId, { status: "results" }));
    const results = await read();

    expect(results?.round?.images.find((image) => image._id === imageIds[1])).toMatchObject({
      authorName: "TestPlayer2",
      voteCount: 1,
      isWinner: true,
    });
    expect(results?.round?.roastLines).toEqual([{ kind: "intro", line: "not yet" }]);
  });
});

describe("display vote progress", () => {
  it("ignores votes from disconnected players", async () => {
    const t = convexTest(schema);
    const { roomCode, roundId, playerIds, imageIds } = await seedGame(t, "voting");
    await vote(t, roundId, playerIds[0], imageIds[1]);
    await vote(t, roundId, playerIds[1], imageIds[0]);
    await t.run((ctx) => ctx.db.patch(playerIds[0], { status: "disconnected" }));

    const state = await t.query(api.rooms.display.getDisplayRoomState, {
      code: roomCode,
      token: "secret-token",
    });

    expect(state?.round).toMatchObject({ votedCount: 1, voterCount: 2 });
  });
});

describe("failed images on the big screen", () => {
  it("leaves them out of voter eligibility and never crowns them", async () => {
    const t = convexTest(schema);
    const { roomCode, roundId, playerIds, imageIds } = await seedGame(t, "voting", 2);
    await t.run((ctx) =>
      ctx.db.patch(imageIds[1], { imageUrl: "/placeholder.svg", error: "failed" })
    );
    await vote(t, roundId, playerIds[0], imageIds[1]);
    const read = () =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token: "secret-token" });

    const voting = await read();
    expect(voting!.round!.voterCount).toBe(1);
    expect(voting!.round!.images.find((image) => image._id === imageIds[1])?.error).toBe("failed");

    await t.run((ctx) => ctx.db.patch(roundId, { status: "results" }));
    expect((await read())!.round!.images.some((image) => image.isWinner)).toBe(false);
  });
});

describe("roast master", () => {
  it("falls back to the curated bank without API keys", async () => {
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    const [intro, winner] = await roastAndRead(t, roundId);

    expect(intro.kind).toBe("intro");
    expect(intro.line.length).toBeGreaterThan(0);
    expect(winner).toMatchObject({ kind: "winner", imageId: imageIds[1] });
    expect(winner.line).toContain("TestPlayer2");
    expect(winner.line).not.toContain("{winner}");
    expect(llm.create).not.toHaveBeenCalled();
  });

  it("names everyone in a tie and handles a round with no votes", async () => {
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");

    const [, nobody] = await roastAndRead(t, roundId);
    expect(nobody.imageId).toBeUndefined();
    expect(nobody.line.length).toBeGreaterThan(0);

    await vote(t, roundId, playerIds[0], imageIds[1]);
    await vote(t, roundId, playerIds[1], imageIds[0]);
    const [, tie] = await roastAndRead(t, roundId);
    expect(tie.line).toContain("TestPlayer1");
    expect(tie.line).toContain("TestPlayer2");
  });

  it("uses the LLM when configured and keeps player names out of the request", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    llm.create.mockResolvedValue({
      choices: [{ message: { content: '{"winner":"{winner} did that."}' } }],
    });
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    const [intro, winner] = await roastAndRead(t, roundId);

    expect(intro.line).toBe("not yet");
    expect(winner.line).toBe("TestPlayer2 did that.");
    expect(JSON.stringify(llm.create.mock.calls)).not.toContain("TestPlayer");
  });

  it.each(["Go kill  yourself!", "Go kill__yourself!", "Go kill - yourself!"])(
    "replaces the model line %j with the safe line",
    async (unsafe) => {
      vi.stubEnv("OPENAI_API_KEY", "test-key");
      llm.create.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ winner: unsafe }) } }],
      });
      const t = convexTest(schema);
      const { roundId, playerIds, imageIds } = await seedGame(t, "results");
      await vote(t, roundId, playerIds[0], imageIds[1]);

      const [, winner] = await roastAndRead(t, roundId);

      expect(winner.line).toBe(SAFE_ROAST_LINE);
    }
  );

  it.each([
    ["an API error", "request_failed", () => llm.create.mockRejectedValue(new Error("secret payload"))],
    [
      "malformed output",
      "invalid_response",
      () => llm.create.mockResolvedValue({ choices: [{ message: { content: "secret payload" } }] }),
    ],
  ])("falls back on %s and logs only the reason", async (_name, reason, arrange) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    arrange();
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    expect(await roastAndRead(t, roundId)).toHaveLength(2);
    expect(warn.mock.calls).toEqual([["[roast] LLM failed, using fallback", { reason }]]);
    warn.mockRestore();
  });

  it("never congratulates a blank winner when nobody voted", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    llm.create.mockResolvedValue({
      choices: [
        {
          message: {
            content: '{"winner":"Congratulations {winner}, you win!"}',
          },
        },
      ],
    });
    const t = convexTest(schema);
    const { roundId } = await seedGame(t, "results");

    const lines = await roastAndRead(t, roundId);

    expect(llm.create).not.toHaveBeenCalled();
    for (const { line } of lines) {
      expect(line).not.toMatch(/Congratulations ,|\{winner\}|votes are in/i);
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it("falls back past an empty display name", async () => {
    const t = convexTest(schema);
    const { roomId, roomCode, roundId, playerIds, userIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);
    await t.run((ctx) => ctx.db.patch(userIds[1], { displayName: "", username: " " }));

    const [, winner] = await roastAndRead(t, roundId);
    expect(winner.line).toContain("Guest");

    const phone = await asUser(t, userIds[0]).query(api.game.getGameState, { roomId });
    expect(phone!.images.find((image) => image._id === imageIds[1])).toMatchObject({
      authorName: "Guest",
      authorPlayerId: playerIds[1],
    });
    const tv = await t.query(api.rooms.display.getDisplayRoomState, {
      code: roomCode,
      token: "secret-token",
    });
    expect(tv!.round!.images.find((image) => image._id === imageIds[1])?.authorName).toBe("Guest");
  });

  it.each([
    [undefined, 1],
    [true, 1],
    [false, 0],
  ])("is scheduled on results when enableVoiceHost is %s", async (enableVoiceHost, expected) => {
    const t = convexTest(schema);
    const { roomId, roundId } = await seedGame(t, "voting");
    await t.run(async (ctx) => {
      const room = (await ctx.db.get(roomId))!;
      await ctx.db.patch(roomId, { settings: { ...room.settings, enableVoiceHost } });
    });
    vi.advanceTimersByTime(10_000);

    await t.mutation(internal.game.transitionPhase, { roundId });

    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter((job) => job.name.includes("generateRoast"))).toHaveLength(expected);
  });
});

describe("instant roast intro", () => {
  async function enterResults(t: Harness, enableVoiceHost: boolean, withVote: boolean) {
    const seeded = await seedGame(t, "voting");
    const { roomId, roundId, playerIds, imageIds } = seeded;
    await t.run(async (ctx) => {
      const room = (await ctx.db.get(roomId))!;
      await ctx.db.patch(roomId, { settings: { ...room.settings, enableVoiceHost } });
      await ctx.db.patch(roundId, { roastLines: undefined });
    });
    if (withVote) await vote(t, roundId, playerIds[0], imageIds[1]);
    vi.advanceTimersByTime(10_000);
    await t.mutation(internal.game.transitionPhase, { roundId });
    return seeded;
  }

  it("is on phones and the big screen the moment results begin, and survives the punchline", async () => {
    const t = convexTest(schema);
    const { roomId, roomCode, roundId } = await enterResults(t, true, true);

    const phone = await t.query(api.game.getGameState, { roomId });
    const tv = await t.query(api.rooms.display.getDisplayRoomState, {
      code: roomCode,
      token: "secret-token",
    });
    const [intro, ...rest] = phone!.round!.roastLines!;
    expect(intro.kind).toBe("intro");
    expect(ROAST_BANKS).toContain(intro.line);
    expect(rest).toEqual([]);
    expect(phone!.round!.roastAudioStatus).toBe("pending");
    expect(tv!.round!.roastLines).toEqual([intro]);

    const lines = await roastAndRead(t, roundId);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual(intro);
    expect(lines[1].line).toContain("TestPlayer2");
  });

  it("never claims votes came in when nobody voted", async () => {
    const t = convexTest(schema);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const { roundId } = await enterResults(t, true, false);
    random.mockRestore();
    const round = await t.run((ctx) => ctx.db.get(roundId));
    expect(round!.roastLines![0].line).toBe("The ballot box is open, and there is a moth in it.");
  });

  it("is skipped when the voice host is off", async () => {
    const t = convexTest(schema);
    const { roundId } = await enterResults(t, false, true);
    const round = await t.run((ctx) => ctx.db.get(roundId));
    expect(round!.status).toBe("results");
    expect(round!.roastLines).toBeUndefined();
    expect(round!.roastAudioStatus).toBeUndefined();
  });
});

type Settle = { resolve: (response: Response) => void; reject: (error: Error) => void };

describe("studio voice", () => {
  const readRound = (t: Harness, roundId: Id<"rounds">) =>
    t.run(async (ctx) => (await ctx.db.get(roundId))!);

  it("stores one mp3 of the finalized lines and reveals it only with the results", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    llm.create.mockResolvedValue({
      choices: [{ message: { content: '{"winner":"{winner} did that."}' } }],
    });
    const t = convexTest(schema);
    const { roomId, roomCode, roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    await roastAndRead(t, roundId);

    expect(llm.speak).toHaveBeenCalledOnce();
    expect(llm.speak.mock.calls[0]).toMatchObject([
      {
        model: "gpt-4o-mini-tts",
        voice: "ash",
        response_format: "mp3",
        input: "not yet ... TestPlayer2 did that.",
      },
      { signal: expect.any(AbortSignal) },
    ]);
    const { roastAudioStorageId } = await readRound(t, roundId);
    const stored = await t.run(async (ctx) => {
      const blob = (await ctx.storage.get(roastAudioStorageId!))!;
      return { type: blob.type, body: await blob.text() };
    });
    expect(stored).toEqual({ type: "audio/mpeg", body: "mp3-bytes" });

    const phone = () => t.query(api.game.getGameState, { roomId });
    const tv = () =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token: "secret-token" });
    expect((await phone())?.round?.roastAudioUrl).toMatch(/^https:/);
    expect((await tv())?.round?.roastAudioUrl).toMatch(/^https:/);

    await t.run((ctx) => ctx.db.patch(roundId, { status: "voting" }));
    expect((await phone())?.round?.roastAudioUrl).toBeUndefined();
    expect((await phone())?.round?.roastAudioStatus).toBeUndefined();
    expect((await tv())?.round?.roastAudioUrl).toBeUndefined();
    expect((await tv())?.round?.roastAudioStatus).toBeUndefined();
  });

  it.each([
    ["ready", (settle: Settle) => settle.resolve(new Response("mp3-bytes"))],
    ["failed", (settle: Settle) => settle.reject(new Error("secret payload"))],
  ] as const)("shows the text before the speech request ends as %s", async (status, finish) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    let settle: Settle;
    llm.speak.mockImplementation(
      () => new Promise<Response>((resolve, reject) => (settle = { resolve, reject }))
    );
    const t = convexTest(schema);
    const { roomId, roomCode, roundId } = await seedGame(t, "results");
    const phone = async () => (await t.query(api.game.getGameState, { roomId }))!.round!;
    const tv = async () =>
      (await t.query(api.rooms.display.getDisplayRoomState, {
        code: roomCode,
        token: "secret-token",
      }))!.round!;

    const action = t.action(internal.generate.roast.generateRoast, { roundId });
    await vi.waitFor(() => expect(llm.speak).toHaveBeenCalledOnce());

    const { roastLines } = await readRound(t, roundId);
    expect(roastLines).toHaveLength(2);
    for (const round of [await phone(), await tv()]) {
      expect(round).toMatchObject({ roastLines, roastAudioStatus: "pending" });
      expect(round.roastAudioUrl).toBeUndefined();
    }

    finish(settle!);
    await action;

    expect((await readRound(t, roundId)).roastAudioStorageId !== undefined).toBe(
      status === "ready"
    );
    for (const round of [await phone(), await tv()]) {
      expect(round).toMatchObject({ roastLines, roastAudioStatus: status });
      expect(round.roastAudioUrl !== undefined).toBe(status === "ready");
    }
    warn.mockRestore();
  });

  it("never voices unsafe model output", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    llm.create.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ winner: "Go kill yourself!" }) } }],
    });
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);

    await roastAndRead(t, roundId);

    expect(llm.speak.mock.calls[0][0].input).toBe(`not yet ... ${SAFE_ROAST_LINE}`);
  });

  it("caps the speech input", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const t = convexTest(schema);
    const { roundId, playerIds, imageIds } = await seedGame(t, "results");
    await vote(t, roundId, playerIds[0], imageIds[1]);
    await t.run((ctx) =>
      ctx.db.patch(roundId, { roastLines: [{ kind: "intro", line: "a ".repeat(400) }] })
    );

    await roastAndRead(t, roundId);

    expect(llm.speak.mock.calls[0][0].input).toHaveLength(460);
  });

  it.each([
    [
      "an API error",
      "request_failed",
      "failed",
      () => llm.speak.mockRejectedValue(new Error("secret payload")),
    ],
    ["an empty clip", "empty_audio", "failed", () => llm.speak.mockResolvedValue(new Response(""))],
    ["a missing key", "missing_api_key", "unavailable", () => vi.stubEnv("OPENAI_API_KEY", "")],
  ])("keeps the text and drops stale audio on %s", async (_name, reason, status, arrange) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const t = convexTest(schema);
    const { roomId, roundId } = await seedGame(t, "results");
    await roastAndRead(t, roundId);
    expect((await readRound(t, roundId)).roastAudioStorageId).toBeDefined();
    arrange();

    expect(await roastAndRead(t, roundId)).toHaveLength(2);

    expect((await readRound(t, roundId)).roastAudioStorageId).toBeUndefined();
    const state = await t.query(api.game.getGameState, { roomId });
    expect(state?.round?.roastLines).toHaveLength(2);
    expect(state?.round?.roastAudioUrl).toBeUndefined();
    expect(state?.round?.roastAudioStatus).toBe(status);
    expect(warn.mock.calls.map(([, data]) => data)).toEqual([{ reason }]);
    warn.mockRestore();
  });

  it("makes no speech request when disabled", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("ENABLE_VOICE_HOST_TTS", "false");
    const t = convexTest(schema);
    const { roundId } = await seedGame(t, "results");

    expect(await roastAndRead(t, roundId)).toHaveLength(2);
    expect(llm.speak).not.toHaveBeenCalled();
    expect((await readRound(t, roundId)).roastAudioStatus).toBe("unavailable");
  });
});

describe("phone and big screen agreement", () => {
  it("numbers an 8-submission round identically and hides counts until results", async () => {
    const t = convexTest(schema);
    const { roomId, roomCode, playerIds, userIds, roundId } = await seedGame(t, "voting", 8);
    await vote(t, roundId, playerIds[0], (await shuffleImages(t, roundId))[1]);

    const phone = () => asUser(t, userIds[0]).query(api.game.getGameState, { roomId });
    const tv = () =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token: "secret-token" });

    const voting = await phone();
    const votingIds = voting!.images.map((image) => image._id);
    expect(votingIds).toHaveLength(8);
    expect((await tv())!.round!.images.map((image) => image._id)).toEqual(votingIds);
    expect(voting!.images.map((image) => image.voteCount)).toEqual(Array(8).fill(0));

    await t.run((ctx) => ctx.db.patch(roundId, { status: "results" }));
    const results = await phone();
    expect(results!.images.map((image) => image._id)).toEqual(votingIds);
    expect((await tv())!.round!.images.map((image) => image._id)).toEqual(votingIds);
    expect(results!.images.reduce((sum, image) => sum + image.voteCount, 0)).toBe(1);
  });
});

describe("solo rooms on the big screen", () => {
  it("mints a token, counts bot votes and drops bots replaced by a late joiner", async () => {
    const t = convexTest(schema);
    const [hostId, joinerId] = await t.run((ctx) =>
      Promise.all(
        ["Host", "Joiner"].map((displayName) =>
          ctx.db.insert("users", { displayName, onboardingCompleted: true })
        )
      )
    );
    const { roomId, code } = await asUser(t, hostId).mutation(api.rooms.create.createSoloRoom, {
      autoStart: false,
    });
    const token = (await t.run((ctx) => ctx.db.get(roomId)))!.displayToken!;
    expect(token).toMatch(/^[0-9a-f]{48}$/);

    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, { status: "playing", currentRound: 1 });
      const players = await ctx.db
        .query("players")
        .withIndex("by_room", (q) => q.eq("roomId", roomId))
        .collect();
      const questionCardId = await ctx.db.insert("questionCards", { text: "Q", isActive: true });
      const roundId = await ctx.db.insert("rounds", {
        roomId,
        roundNumber: 1,
        questionCardId,
        status: "voting",
        startedAt: Date.now(),
        phaseEndTime: Date.now() + 40_000,
      });
      const imageIds: Id<"generatedImages">[] = [];
      for (const player of players) {
        const promptId = await ctx.db.insert("prompts", {
          roundId,
          playerId: player._id,
          text: "answer",
          submittedAt: Date.now(),
        });
        imageIds.push(
          await ctx.db.insert("generatedImages", {
            promptId,
            imageUrl: "https://example.com/image.webp",
            generatedAt: Date.now(),
          })
        );
      }
      const hostImage = imageIds[players.findIndex((player) => player.isHost)];
      for (const bot of players.filter((player) => player.isBot)) {
        await ctx.db.insert("votes", {
          roundId,
          voterId: bot._id,
          imageId: hostImage,
          submittedAt: Date.now(),
        });
      }
    });

    const read = () => t.query(api.rooms.display.getDisplayRoomState, { code, token });
    const before = await read();
    expect(before!.players).toHaveLength(4);
    expect(before!.round).toMatchObject({ votedCount: 3, voterCount: 4 });

    await asUser(t, joinerId).mutation(api.rooms.join.joinRoom, { code });

    const after = await read();
    const phone = await asUser(t, hostId).query(api.game.getGameState, { roomId });
    expect(after!.players.map((player) => player._id)).toEqual(
      phone!.players.map((player) => player._id)
    );
    expect(after!.players).toHaveLength(4);
    expect(after!.round).toMatchObject({ votedCount: 2, voterCount: 4 });
  });

  it("skips bots when the host leaves and rotates the token for the human successor", async () => {
    const t = convexTest(schema);
    const [hostId, joinerId] = await t.run((ctx) =>
      Promise.all(
        ["Host", "Joiner"].map((displayName) =>
          ctx.db.insert("users", { displayName, onboardingCompleted: true })
        )
      )
    );
    const { roomId, code } = await asUser(t, hostId).mutation(api.rooms.create.createSoloRoom, {
      autoStart: false,
    });
    await asUser(t, joinerId).mutation(api.rooms.join.joinRoom, { code });
    await asUser(t, hostId).mutation(api.rooms.customDecks.createCustomDeck, {
      roomId,
      title: "Host deck",
      occasion: "custom",
      prompts: ["Maya's midnight taco parade"],
    });
    expect((await t.run((ctx) => ctx.db.get(roomId)))!.customDeckId).toBeDefined();
    const oldToken = (await t.run((ctx) => ctx.db.get(roomId)))!.displayToken;

    await asUser(t, hostId).mutation(api.rooms.players.leaveRoom, { roomId });

    const room = (await t.run((ctx) => ctx.db.get(roomId)))!;
    expect(room.hostId).toBe(joinerId);
    expect(room.displayToken).toMatch(/^[0-9a-f]{48}$/);
    expect(room.displayToken).not.toBe(oldToken);
    expect(room.customDeckId).toBeUndefined();
  });
});

describe("private custom prompts", () => {
  const secret = "Maya's midnight taco parade";

  it("reach the TV, the roast and members but never outsiders or the public recap", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    llm.create.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ winner: "{winner} won." }) } }],
    });
    const t = convexTest(schema);
    const { roomId, roomCode, roundId, playerIds, userIds, imageIds } = await seedGame(t, "results");
    await t.run((ctx) => ctx.db.patch(roundId, { customPromptText: secret }));
    await vote(t, roundId, playerIds[0], imageIds[1]);
    await roastAndRead(t, roundId);
    expect(JSON.stringify(llm.create.mock.calls)).toContain(secret);

    const readDisplay = (token: string) =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token });
    expect((await readDisplay("secret-token"))?.round?.question).toBe(secret);
    expect(await readDisplay("wrong-token")).toBeNull();

    const member = await asUser(t, userIds[1]).query(api.game.getGameState, { roomId });
    expect(member?.round?.question).toBe(secret);
    expect(member?.round?.roastLines).toHaveLength(2);
    expect(member?.round?.roastAudioUrl).toMatch(/^https:/);
    expect(member?.round?.roastAudioStatus).toBe("ready");
    expect((await readDisplay("secret-token"))?.round?.roastAudioUrl).toBe(
      member?.round?.roastAudioUrl
    );

    const outsider = await t.query(api.game.getGameState, { roomId });
    expect(outsider?.round?.question).toBe("[Private Custom Prompt]");
    expect(outsider?.round?.roastLines).toBeUndefined();
    expect(outsider?.round?.roastAudioUrl).toBeUndefined();
    expect(outsider?.round?.roastAudioStatus).toBeUndefined();
    const stranger = await t.run((ctx) => ctx.db.insert("users", { displayName: "Stranger" }));
    const nonMember = await asUser(t, stranger).query(api.game.getGameState, { roomId });
    expect(nonMember?.round?.roastLines).toBeUndefined();
    expect(nonMember?.round?.roastAudioUrl).toBeUndefined();
    expect(nonMember?.round?.roastAudioStatus).toBeUndefined();
    await t.run((ctx) => ctx.db.patch(playerIds[1], { status: "kicked" }));
    const kicked = await asUser(t, userIds[1]).query(api.game.getGameState, { roomId });
    expect(kicked?.round?.roastAudioUrl).toBeUndefined();
    expect(kicked?.round?.roastAudioStatus).toBeUndefined();
    await t.run((ctx) => ctx.db.patch(playerIds[1], { status: "connected" }));

    await t.run((ctx) => ctx.db.patch(roundId, { status: "complete", startedAt: Date.now() }));
    await t.mutation(internal.game.endGame, { roomId });

    const recap = await t.query(api.game.getPublicGameRecap, { roomId });
    expect(recap?.roundHighlights[0].question).toBe("[Private Custom Prompt]");
    expect(recap?.roundHighlights[0].winners).toHaveLength(1);
    expect(recap?.sampleQuestion).toBeUndefined();
    expect(JSON.stringify(recap)).not.toContain(secret);
    const stored = await t.run((ctx) => ctx.db.query("gameRecaps").collect());
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(secret);
  });

  it("are not quoted in the gremlins' publicly visible answers", async () => {
    const t = convexTest(schema);
    const { roomId, roundId, playerIds, userIds } = await seedGame(t, "prompt");
    await t.run(async (ctx) => {
      await ctx.db.patch(roundId, { customPromptText: secret });
      await ctx.db.patch(playerIds[2], { isBot: true, botPersona: "literal-larry" });
      const seeded = await ctx.db
        .query("prompts")
        .withIndex("by_round_and_player", (q) =>
          q.eq("roundId", roundId).eq("playerId", playerIds[2])
        )
        .unique();
      await ctx.db.delete(seeded!._id);
    });

    await asUser(t, userIds[0]).mutation(api.game.submitPrompt, { roomId, prompt: "a sleepy cat" });

    const botPrompt = await t.run((ctx) =>
      ctx.db
        .query("prompts")
        .withIndex("by_round_and_player", (q) =>
          q.eq("roundId", roundId).eq("playerId", playerIds[2])
        )
        .unique()
    );
    expect(botPrompt?.text).toContain("this exact prompt");
    expect(botPrompt?.text.toLowerCase()).not.toContain(secret.toLowerCase());
  });
});

describe("host transfer", () => {
  it("revokes the former host's big screen link and gives the new host a fresh one", async () => {
    const t = convexTest(schema);
    const { roomId, roomCode, userIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 3 }
    );
    const read = (token: string) =>
      t.query(api.rooms.display.getDisplayRoomState, { code: roomCode, token });
    const oldToken = await asUser(t, userIds[0]).mutation(api.rooms.display.ensureDisplayToken, {
      roomId,
    });

    await asUser(t, userIds[0]).mutation(api.rooms.players.leaveRoom, { roomId });

    expect(await read(oldToken)).toBeNull();
    const newToken = await asUser(t, userIds[1]).mutation(api.rooms.display.ensureDisplayToken, {
      roomId,
    });
    expect(newToken).toMatch(/^[0-9a-f]{48}$/);
    expect(newToken).not.toBe(oldToken);
    expect(await read(newToken)).toMatchObject({ code: roomCode });
  });
});
