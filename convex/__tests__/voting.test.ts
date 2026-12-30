import { convexTest, type TestConvex } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import {
  ALL_IMAGES_FAILED_MESSAGE,
  calculateVotingEligibility,
  haveAllEligiblePlayersVoted,
  validateVote,
  shouldTriggerEarlyVotingTransition,
} from "../lib/gameLogic";
import {
  createPlayer,
  createPrompt,
  createGeneratedImage,
  createVote,
  createGameScenario,
  resetIdCounter,
  generateId,
} from "./fixtures";

describe("calculateVotingEligibility", () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it("returns all players as eligible when there are multiple prompts", () => {
    const { players, prompts } = createGameScenario(3);

    const eligibility = calculateVotingEligibility(players, prompts);

    expect(eligibility).toHaveLength(3);
    expect(eligibility.every(e => e.isEligible)).toBe(true);
  });

  it("marks player as ineligible when only their own image exists", () => {
    const roomId = generateId("rooms");
    const roundId = generateId("rounds");

    const player = createPlayer({ roomId });
    const prompt = createPrompt(player._id, roundId);

    const eligibility = calculateVotingEligibility([player], [prompt]);

    expect(eligibility).toHaveLength(1);
    expect(eligibility[0].isEligible).toBe(false);
    expect(eligibility[0].reason).toBe("Only own image available");
  });

  it("marks player as eligible if they did not submit but others did", () => {
    const roomId = generateId("rooms");
    const roundId = generateId("rounds");

    const player1 = createPlayer({ roomId });
    const player2 = createPlayer({ roomId });

    const prompt = createPrompt(player1._id, roundId);

    const eligibility = calculateVotingEligibility([player1, player2], [prompt]);

    const player1Eligibility = eligibility.find(e => e.playerId === player1._id);
    expect(player1Eligibility?.isEligible).toBe(false);

    const player2Eligibility = eligibility.find(e => e.playerId === player2._id);
    expect(player2Eligibility?.isEligible).toBe(true);
  });

  it("marks disconnected players as ineligible", () => {
    const { players, prompts } = createGameScenario(2);
    players[1].status = "disconnected";

    const eligibility = calculateVotingEligibility(players, prompts);

    const disconnectedPlayer = eligibility.find(e => e.playerId === players[1]._id);
    expect(disconnectedPlayer?.isEligible).toBe(false);
    expect(disconnectedPlayer?.reason).toBe("Player is not connected");
  });

  it("marks kicked players as ineligible", () => {
    const { players, prompts } = createGameScenario(2);
    players[1].status = "kicked";

    const eligibility = calculateVotingEligibility(players, prompts);

    const kickedPlayer = eligibility.find(e => e.playerId === players[1]._id);
    expect(kickedPlayer?.isEligible).toBe(false);
  });

  it("handles empty players list", () => {
    const eligibility = calculateVotingEligibility([], []);
    expect(eligibility).toHaveLength(0);
  });

  it("handles empty prompts list (no one submitted)", () => {
    const roomId = generateId("rooms");
    const player1 = createPlayer({ roomId });
    const player2 = createPlayer({ roomId });

    const eligibility = calculateVotingEligibility([player1, player2], []);

    expect(eligibility).toHaveLength(2);
    expect(eligibility.every(e => e.isEligible)).toBe(true);
  });
});

describe("haveAllEligiblePlayersVoted", () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it("returns true when all eligible players have voted", () => {
    const { players, prompts, images, roundId } = createGameScenario(3);

    const eligibility = calculateVotingEligibility(players, prompts);

    const votes = [
      createVote(players[0]._id, images[1]._id, roundId),
      createVote(players[1]._id, images[2]._id, roundId),
      createVote(players[2]._id, images[0]._id, roundId),
    ];

    const result = haveAllEligiblePlayersVoted(eligibility, votes);
    expect(result).toBe(true);
  });

  it("returns false when some eligible players have not voted", () => {
    const { players, prompts, images, roundId } = createGameScenario(3);

    const eligibility = calculateVotingEligibility(players, prompts);

    const votes = [createVote(players[0]._id, images[1]._id, roundId)];

    const result = haveAllEligiblePlayersVoted(eligibility, votes);
    expect(result).toBe(false);
  });

  it("returns false when there are no eligible voters", () => {
    const roomId = generateId("rooms");
    const roundId = generateId("rounds");

    const player = createPlayer({ roomId });
    const prompt = createPrompt(player._id, roundId);

    const eligibility = calculateVotingEligibility([player], [prompt]);
    const result = haveAllEligiblePlayersVoted(eligibility, []);

    expect(result).toBe(false);
  });

  it("returns true when ineligible players have not voted but eligible ones have", () => {
    const roomId = generateId("rooms");
    const roundId = generateId("rounds");

    const player1 = createPlayer({ roomId });
    const player2 = createPlayer({ roomId });
    const player3 = createPlayer({ roomId, status: "disconnected" });

    const prompts = [
      createPrompt(player1._id, roundId),
      createPrompt(player2._id, roundId),
    ];
    const images = prompts.map(p => createGeneratedImage(p._id));

    const eligibility = calculateVotingEligibility([player1, player2, player3], prompts);

    const votes = [
      createVote(player1._id, images[1]._id, roundId),
      createVote(player2._id, images[0]._id, roundId),
    ];

    const result = haveAllEligiblePlayersVoted(eligibility, votes);
    expect(result).toBe(true);
  });
});

describe("validateVote", () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it("returns valid for voting on another player's image", () => {
    const { players, prompts, images } = createGameScenario(2);

    const result = validateVote(
      players[0]._id,
      images[1]._id,
      images,
      prompts
    );

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it("returns invalid when voting for own image", () => {
    const { players, prompts, images } = createGameScenario(2);

    const result = validateVote(
      players[0]._id,
      images[0]._id,
      images,
      prompts
    );

    expect(result.valid).toBe(false);
    expect(result.error).toBe("Cannot vote for your own image");
  });

  it("returns invalid when image does not exist", () => {
    const { players, prompts, images } = createGameScenario(2);
    const fakeImageId = generateId("generatedImages");

    const result = validateVote(
      players[0]._id,
      fakeImageId,
      images,
      prompts
    );

    expect(result.valid).toBe(false);
    expect(result.error).toBe("Image not found");
  });

  it("returns invalid when prompt for image does not exist", () => {
    const { players, prompts } = createGameScenario(2);

    const orphanPromptId = generateId("prompts");
    const orphanImage = createGeneratedImage(orphanPromptId);

    const result = validateVote(
      players[0]._id,
      orphanImage._id,
      [orphanImage],
      prompts
    );

    expect(result.valid).toBe(false);
    expect(result.error).toBe("Prompt not found for image");
  });
});

describe("shouldTriggerEarlyVotingTransition", () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it("returns true when all eligible players have voted", () => {
    const { players, prompts, images, roundId } = createGameScenario(3);

    const votes = [
      createVote(players[0]._id, images[1]._id, roundId),
      createVote(players[1]._id, images[2]._id, roundId),
      createVote(players[2]._id, images[0]._id, roundId),
    ];

    const result = shouldTriggerEarlyVotingTransition(players, prompts, votes);
    expect(result).toBe(true);
  });

  it("returns false when not all eligible players have voted", () => {
    const { players, prompts, images, roundId } = createGameScenario(3);

    const votes = [
      createVote(players[0]._id, images[1]._id, roundId),
      createVote(players[1]._id, images[2]._id, roundId),
    ];

    const result = shouldTriggerEarlyVotingTransition(players, prompts, votes);
    expect(result).toBe(false);
  });

  it("ignores disconnected players in eligibility check", () => {
    const { players, prompts, images, roundId } = createGameScenario(3);
    players[2].status = "disconnected";

    const votes = [
      createVote(players[0]._id, images[1]._id, roundId),
      createVote(players[1]._id, images[2]._id, roundId),
    ];

    const result = shouldTriggerEarlyVotingTransition(players, prompts, votes);
    expect(result).toBe(true);
  });
});

describe("rounds with failed images", () => {
  type Harness = TestConvex<typeof schema>;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function seedRound(
    t: Harness,
    status: "generating" | "voting",
    failedPlayers: number[]
  ) {
    const { roomId, playerIds, userIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 3 }
    );
    const seeded = await t.run(async (ctx) => {
      await ctx.db.patch(roomId, {
        status: "playing",
        currentRound: 1,
        startedAt: Date.now(),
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
        startedAt: Date.now(),
        phaseEndTime: Date.now() + 30_000,
      });
      const imageIds: Id<"generatedImages">[] = [];
      for (const [index, playerId] of playerIds.entries()) {
        const promptId = await ctx.db.insert("prompts", {
          roundId,
          playerId,
          text: `answer ${index}`,
          submittedAt: Date.now(),
        });
        imageIds.push(
          await ctx.db.insert("generatedImages", {
            promptId,
            generatedAt: Date.now(),
            ...(failedPlayers.includes(index)
              ? { imageUrl: "/placeholder.svg", error: "This image couldn't be generated." }
              : { imageUrl: `https://example.com/${index}.webp` }),
          })
        );
      }
      return { roundId, imageIds };
    });
    const asPlayer = (index: number) =>
      t.withIdentity({ subject: `${userIds[index]}|test_session` });
    return { roomId, asPlayer, ...seeded };
  }

  it("rejects a vote for a failed image with a ConvexError", async () => {
    const t = convexTest(schema);
    const { roomId, imageIds, asPlayer } = await seedRound(t, "voting", [1]);

    const vote = asPlayer(0).mutation(api.game.submitVote, { roomId, imageId: imageIds[1] });

    await expect(vote).rejects.toBeInstanceOf(ConvexError);
    await expect(vote).rejects.toThrow("That image failed to generate — pick another.");
    expect(await t.run((ctx) => ctx.db.query("votes").collect())).toEqual([]);
  });

  it("goes straight to results when every image failed", async () => {
    const t = convexTest(schema);
    const { roomId, roundId, asPlayer } = await seedRound(t, "generating", [0, 1, 2]);

    await t.mutation(internal.game.transitionPhase, {
      roundId,
      expectedStatus: "generating",
    });

    const state = await asPlayer(0).query(api.game.getGameState, { roomId });
    expect(state!.round).toMatchObject({
      status: "results",
      generationError: ALL_IMAGES_FAILED_MESSAGE,
    });
    expect(state!.images).toHaveLength(3);
    for (const image of state!.images) {
      expect(image).toMatchObject({ isWinner: false });
      expect(image.error).toBeTruthy();
    }
  });

  it("still opens voting when one image is usable", async () => {
    const t = convexTest(schema);
    const { roundId } = await seedRound(t, "generating", [0, 1]);

    await t.mutation(internal.game.transitionPhase, {
      roundId,
      expectedStatus: "generating",
    });

    expect((await t.run((ctx) => ctx.db.get(roundId)))?.status).toBe("voting");
  });

  it("leaves the generating phase early once generation is marked failed", async () => {
    const t = convexTest(schema);
    const { roundId } = await seedRound(t, "generating", [0, 1, 2]);

    await t.mutation(internal.game.markGenerationFailed, {
      roundId,
      error: "Daily image generation limit reached.",
    });
    vi.advanceTimersByTime(600);
    await t.finishInProgressScheduledFunctions();

    expect(await t.run((ctx) => ctx.db.get(roundId))).toMatchObject({
      status: "results",
      generationError: "Daily image generation limit reached.",
    });
  });
});

describe("starting a game", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function seedStartingRoom(startedMsAgo: number) {
    const t = convexTest(schema);
    const { roomId, userIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 2 }
    );
    await t.run((ctx) =>
      ctx.db.patch(roomId, { status: "starting", startedAt: Date.now() - startedMsAgo })
    );
    const host = t.withIdentity({ subject: `${userIds[0]}|test_session` });
    return { t, roomId, host };
  }

  it("lets the host retry a start that stalled for over a minute", async () => {
    const { t, roomId, host } = await seedStartingRoom(61_000);
    expect(await host.mutation(api.game.startGame, { roomId })).toEqual({ ok: true });
    expect((await t.run((ctx) => ctx.db.get(roomId)))?.startedAt).toBe(Date.now());
  });

  it("rejects a second start while the first is in progress", async () => {
    const { roomId, host } = await seedStartingRoom(5_000);
    await expect(host.mutation(api.game.startGame, { roomId })).rejects.toThrow(
      "Game already started"
    );
  });

  it("initializes a room only once", async () => {
    const { t, roomId } = await seedStartingRoom(0);
    await t.run((ctx) =>
      ctx.db.insert("questionCards", { text: "Worst pet for an astronaut", isActive: true })
    );

    await t.mutation(internal.game.initializeGame, { roomId });
    await t.mutation(internal.game.initializeGame, { roomId });

    expect(await t.run((ctx) => ctx.db.query("rounds").collect())).toHaveLength(1);
  });
});
