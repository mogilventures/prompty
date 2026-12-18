import { convexTest } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { Id } from "../_generated/dataModel";
import { getPromptPhaseDurationMs } from "../game/phases";

describe("Game Over, Play Again, timePerRound, and Real Stats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-01T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("timePerRound handling", () => {
    it("clamps timePerRound into [30, 300] seconds with 60s fallback", () => {
      expect(getPromptPhaseDurationMs(undefined)).toBe(60_000);
      expect(getPromptPhaseDurationMs(0)).toBe(60_000);
      expect(getPromptPhaseDurationMs(10)).toBe(30_000);
      expect(getPromptPhaseDurationMs(45)).toBe(45_000);
      expect(getPromptPhaseDurationMs(120)).toBe(120_000);
      expect(getPromptPhaseDurationMs(500)).toBe(300_000);
    });

    it("honors room.settings.timePerRound in initializeGame, startNextRound, and transitionPhase", async () => {
      const t = convexTest(schema);
      const { roomId } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 2 }
      );

      // Set custom 120s prompt timer and seed a question card
      await t.run(async (ctx) => {
        const room = await ctx.db.get(roomId);
        if (!room) throw new Error("Missing room");
        await ctx.db.patch(roomId, {
          status: "starting",
          currentRound: 1,
          startedAt: Date.now(),
          settings: { ...room.settings, timePerRound: 120 },
        });
        await ctx.db.insert("questionCards", {
          text: "Best pet for an astronaut",
          isActive: true,
        });
        await ctx.db.insert("questionCards", {
          text: "Worst first date location",
          isActive: true,
        });
      });

      await t.mutation(internal.game.initializeGame, { roomId });

      const round1 = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room_and_number", (q) =>
            q.eq("roomId", roomId).eq("roundNumber", 1)
          )
          .unique()
      );

      expect(round1).not.toBeNull();
      expect(round1!.phaseEndTime! - round1!.startedAt).toBe(120_000);

      // Advance 5 seconds: early transition must NOT be ignored by the 1s race guard
      // even though 120s != default 60s.
      vi.advanceTimersByTime(5_000);
      await t.mutation(internal.game.transitionPhase, { roundId: round1!._id });

      const round1After = await t.run(async (ctx) => ctx.db.get(round1!._id));
      expect(round1After?.status).toBe("generating");

      // Update room to 45s and verify startNextRound honors 45s
      await t.run(async (ctx) => {
        const room = await ctx.db.get(roomId);
        if (!room) throw new Error("Missing room");
        await ctx.db.patch(roomId, {
          settings: { ...room.settings, timePerRound: 45 },
        });
      });

      await t.mutation(internal.game.startNextRound, { roomId });

      const round2 = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room_and_number", (q) =>
            q.eq("roomId", roomId).eq("roundNumber", 2)
          )
          .unique()
      );

      expect(round2).not.toBeNull();
      expect(round2!.phaseEndTime! - round2!.startedAt).toBe(45_000);
    });
  });

  describe("endGame stats persistence", () => {
    it("increments gamesPlayed, gamesWon, and totalScore for clear winner and skips kicked players", async () => {
      const t = convexTest(schema);
      const { roomId, playerIds, userIds } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 4 }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, { status: "playing", startedAt: Date.now() - 60_000 });
        await ctx.db.patch(playerIds[0], { score: 220 });
        await ctx.db.patch(playerIds[1], { score: 110 });
        await ctx.db.patch(playerIds[2], { score: 40 });
        await ctx.db.patch(playerIds[3], { score: 300, status: "kicked" });
      });

      await t.mutation(internal.game.endGame, { roomId });

      // Calling endGame a second time must be idempotent
      await t.mutation(internal.game.endGame, { roomId });

      const users = await t.run(async (ctx) =>
        Promise.all(userIds.map((id) => ctx.db.get(id)))
      );

      expect(users[0]?.gamesPlayed).toBe(1);
      expect(users[0]?.gamesWon).toBe(1);
      expect(users[0]?.totalScore).toBe(220);

      expect(users[1]?.gamesPlayed).toBe(1);
      expect(users[1]?.gamesWon).toBe(0);
      expect(users[1]?.totalScore).toBe(110);

      expect(users[2]?.gamesPlayed).toBe(1);
      expect(users[2]?.gamesWon).toBe(0);
      expect(users[2]?.totalScore).toBe(40);

      // Kicked player should not receive game stats or block player 0 from winning
      expect(users[3]?.gamesPlayed).toBe(0);
      expect(users[3]?.gamesWon).toBe(0);
      expect(users[3]?.totalScore).toBe(0);
    });

    it("credits both tied top scorers with a win when topScore > 0", async () => {
      const t = convexTest(schema);
      const { roomId, playerIds, userIds } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 3 }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, { status: "playing" });
        await ctx.db.patch(playerIds[0], { score: 150 });
        await ctx.db.patch(playerIds[1], { score: 150 });
        await ctx.db.patch(playerIds[2], { score: 80 });
      });

      await t.mutation(internal.game.endGame, { roomId });

      const users = await t.run(async (ctx) =>
        Promise.all(userIds.map((id) => ctx.db.get(id)))
      );

      expect(users[0]?.gamesWon).toBe(1);
      expect(users[1]?.gamesWon).toBe(1);
      expect(users[2]?.gamesWon).toBe(0);
      expect(users.every((u) => u?.gamesPlayed === 1)).toBe(true);
    });

    it("awards zero wins when all players finish with 0 points", async () => {
      const t = convexTest(schema);
      const { roomId, userIds } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 2 }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, { status: "playing" });
      });

      await t.mutation(internal.game.endGame, { roomId });

      const users = await t.run(async (ctx) =>
        Promise.all(userIds.map((id) => ctx.db.get(id)))
      );

      expect(users[0]?.gamesPlayed).toBe(1);
      expect(users[0]?.gamesWon).toBe(0);
      expect(users[1]?.gamesPlayed).toBe(1);
      expect(users[1]?.gamesWon).toBe(0);
    });
  });

  describe("playAgain mutation", () => {
    it("resets room and player scores for host and rejects non-host or unfinished rooms", async () => {
      const t = convexTest(schema);
      const { roomId, playerIds, userIds } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 2 }
      );

      const hostClient = t.withIdentity({ subject: userIds[0] });
      const guestClient = t.withIdentity({ subject: userIds[1] });

      // Reject while room is still waiting
      await expect(
        hostClient.mutation(api.game.playAgain, { roomId })
      ).rejects.toThrow("Game must be finished");

      // Finish the room with scores and an existing Round 1
      await t.run(async (ctx) => {
        const cardId = await ctx.db.insert("questionCards", {
          text: "First game prompt",
          isActive: true,
        });
        await ctx.db.patch(roomId, {
          status: "finished",
          currentRound: 1,
          startedAt: Date.now() - 90_000,
          finishedAt: Date.now() - 5_000,
        });
        await ctx.db.patch(playerIds[0], { score: 120 });
        await ctx.db.patch(playerIds[1], { score: 60 });
        await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: cardId,
          status: "complete",
          startedAt: Date.now() - 90_000,
          endedAt: Date.now() - 5_000,
        });
      });

      // Reject unauthenticated and non-host callers
      await expect(
        t.mutation(api.game.playAgain, { roomId })
      ).rejects.toThrow("Not authenticated");

      await expect(
        guestClient.mutation(api.game.playAgain, { roomId })
      ).rejects.toThrow("Only the host");

      // Host triggers playAgain
      await hostClient.mutation(api.game.playAgain, { roomId });

      const afterReset = await t.run(async (ctx) => {
        const room = await ctx.db.get(roomId);
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        return { room, players };
      });

      expect(afterReset.room?.status).toBe("waiting");
      expect(afterReset.room?.currentRound).toBeUndefined();
      expect(afterReset.room?.startedAt).toBeUndefined();
      expect(afterReset.room?.finishedAt).toBeUndefined();
      expect(afterReset.players.every((p) => p.score === 0)).toBe(true);

      // Verify a rematch can initialize Round 1 and accept prompts without unique-index collisions
      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "starting",
          currentRound: 1,
          startedAt: Date.now(),
        });
      });
      await t.mutation(internal.game.initializeGame, { roomId });

      await hostClient.mutation(api.game.submitPrompt, {
        roomId,
        prompt: "A pixel-art dragon eating ramen",
      });

      const rematchState = await hostClient.query(api.game.getGameState, { roomId });
      expect(rematchState?.room.status).toBe("playing");
      expect(rematchState?.myPrompt).toBe("A pixel-art dragon eating ramen");
    });
  });

  describe("getGameSummary query", () => {
    it("returns real match metadata, ranked players, round winning images, and valid image count", async () => {
      const t = convexTest(schema);
      const { roomId, playerIds, userIds, roomCode } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 3, hostName: "Friday Night Party" }
      );

      const startedAt = Date.now() - 185_000;
      const finishedAt = Date.now();

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "finished",
          currentRound: 2,
          startedAt,
          finishedAt,
        });
        await ctx.db.patch(playerIds[0], { score: 110 });
        await ctx.db.patch(playerIds[1], { score: 110 });
        await ctx.db.patch(playerIds[2], { score: 20 });

        const card1 = await ctx.db.insert("questionCards", {
          text: "Most chaotic kitchen appliance",
          isActive: true,
        });
        const card2 = await ctx.db.insert("questionCards", {
          text: "Secret boss in a grocery store",
          isActive: true,
        });

        // Round 1: Player 0 wins with 2 votes, Player 1 has 1 vote, Player 2 had an error image
        const round1 = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: card1,
          status: "complete",
          startedAt: startedAt + 1_000,
          endedAt: startedAt + 90_000,
        });
        const p1Prompt0 = await ctx.db.insert("prompts", {
          roundId: round1,
          playerId: playerIds[0],
          text: "A toaster shooting lasers",
          submittedAt: startedAt + 5_000,
        });
        const p1Prompt1 = await ctx.db.insert("prompts", {
          roundId: round1,
          playerId: playerIds[1],
          text: "A haunted blender",
          submittedAt: startedAt + 6_000,
        });
        const p1Prompt2 = await ctx.db.insert("prompts", {
          roundId: round1,
          playerId: playerIds[2],
          text: "Broken microwave",
          submittedAt: startedAt + 7_000,
        });

        const img1A = await ctx.db.insert("generatedImages", {
          promptId: p1Prompt0,
          imageUrl: "https://cdn.example.com/r1-laser-toaster.webp",
          generatedAt: startedAt + 15_000,
        });
        const img1B = await ctx.db.insert("generatedImages", {
          promptId: p1Prompt1,
          imageUrl: "https://cdn.example.com/r1-blender.webp",
          generatedAt: startedAt + 16_000,
        });
        // Error image must not count toward totalImagesGenerated
        await ctx.db.insert("generatedImages", {
          promptId: p1Prompt2,
          imageUrl: "/placeholder.svg?text=Error",
          error: "Model timeout",
          generatedAt: startedAt + 17_000,
        });

        await ctx.db.insert("votes", {
          roundId: round1,
          voterId: playerIds[1],
          imageId: img1A,
          submittedAt: startedAt + 30_000,
        });
        await ctx.db.insert("votes", {
          roundId: round1,
          voterId: playerIds[2],
          imageId: img1A,
          submittedAt: startedAt + 31_000,
        });
        await ctx.db.insert("votes", {
          roundId: round1,
          voterId: playerIds[0],
          imageId: img1B,
          submittedAt: startedAt + 32_000,
        });

        // Round 2: No votes cast -> 0 winners, 1 valid image
        const round2 = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 2,
          questionCardId: card2,
          status: "complete",
          startedAt: startedAt + 100_000,
          endedAt: finishedAt,
        });
        const p2Prompt1 = await ctx.db.insert("prompts", {
          roundId: round2,
          playerId: playerIds[1],
          text: "A shopping cart mech",
          submittedAt: startedAt + 110_000,
        });
        await ctx.db.insert("generatedImages", {
          promptId: p2Prompt1,
          imageUrl: "https://cdn.example.com/r2-cart-mech.webp",
          generatedAt: startedAt + 120_000,
        });
      });

      const hostSummary = await t
        .withIdentity({ subject: userIds[0] })
        .query(api.game.getGameSummary, { roomId });

      const guestSummary = await t
        .withIdentity({ subject: userIds[1] })
        .query(api.game.getGameSummary, { roomId });

      expect(hostSummary).not.toBeNull();
      expect(hostSummary!.roomCode).toBe(roomCode);
      expect(hostSummary!.roomName).toBe("Friday Night Party");
      expect(hostSummary!.isHost).toBe(true);
      expect(guestSummary!.isHost).toBe(false);
      expect(hostSummary!.startedAt).toBe(startedAt);
      expect(hostSummary!.finishedAt).toBe(finishedAt);
      expect(hostSummary!.roundsPlayed).toBe(2);
      expect(hostSummary!.totalImagesGenerated).toBe(3);

      // Competition ranking: two #1 ties, then #3
      expect(hostSummary!.players.map((p) => ({ name: p.displayName, score: p.score, rank: p.rank }))).toEqual([
        { name: "TestPlayer1", score: 110, rank: 1 },
        { name: "TestPlayer2", score: 110, rank: 1 },
        { name: "TestPlayer3", score: 20, rank: 3 },
      ]);

      expect(hostSummary!.roundHighlights).toHaveLength(2);
      expect(hostSummary!.roundHighlights[0]).toMatchObject({
        roundNumber: 1,
        question: "Most chaotic kitchen appliance",
      });
      expect(hostSummary!.roundHighlights[0].winners).toEqual([
        expect.objectContaining({
          imageUrl: "https://cdn.example.com/r1-laser-toaster.webp",
          promptText: "A toaster shooting lasers",
          authorName: "TestPlayer1",
          voteCount: 2,
          roundNumber: 1,
        }),
      ]);
      expect(hostSummary!.roundHighlights[1].winners).toEqual([]);
    });

    it("excludes earlier game rounds from getGameSummary after a playAgain rematch", async () => {
      const t = convexTest(schema);
      const { roomId, userIds, playerIds } = await t.mutation(
        internal.__tests__.fixtures.createTestRoom,
        { playerCount: 2 }
      );

      await t.run(async (ctx) => {
        const card1 = await ctx.db.insert("questionCards", {
          text: "Game 1 old prompt",
          category: "funny",
          isActive: true,
        });
        const card2 = await ctx.db.insert("questionCards", {
          text: "Game 2 fresh prompt",
          category: "creative",
          isActive: true,
        });

        // Old Game 1 round (finished earlier)
        const game1Start = Date.now() - 600_000;
        const oldRound = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: card1,
          status: "complete",
          startedAt: game1Start + 1_000,
          endedAt: game1Start + 60_000,
        });
        const oldPrompt = await ctx.db.insert("prompts", {
          roundId: oldRound,
          playerId: playerIds[0],
          text: "Old game winner",
          submittedAt: game1Start + 5_000,
        });
        await ctx.db.insert("generatedImages", {
          promptId: oldPrompt,
          imageUrl: "https://cdn.example.com/game1-old.webp",
          generatedAt: game1Start + 10_000,
        });

        // New Game 2 (rematch) started more recently
        const game2Start = Date.now() - 120_000;
        const game2End = Date.now() - 10_000;
        await ctx.db.patch(roomId, {
          status: "finished",
          currentRound: 1,
          startedAt: game2Start,
          finishedAt: game2End,
        });
        const newRound = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: card2,
          status: "complete",
          startedAt: game2Start + 1_000,
          endedAt: game2End,
        });
        const newPrompt = await ctx.db.insert("prompts", {
          roundId: newRound,
          playerId: playerIds[1],
          text: "Fresh rematch winner",
          submittedAt: game2Start + 5_000,
        });
        const newImg = await ctx.db.insert("generatedImages", {
          promptId: newPrompt,
          imageUrl: "https://cdn.example.com/game2-fresh.webp",
          generatedAt: game2Start + 10_000,
        });
        await ctx.db.insert("votes", {
          roundId: newRound,
          voterId: playerIds[0],
          imageId: newImg,
          submittedAt: game2Start + 20_000,
        });
      });

      const summary = await t
        .withIdentity({ subject: userIds[0] })
        .query(api.game.getGameSummary, { roomId });

      expect(summary).not.toBeNull();
      expect(summary!.roundsPlayed).toBe(1);
      expect(summary!.totalImagesGenerated).toBe(1);
      expect(summary!.roundHighlights).toHaveLength(1);
      expect(summary!.roundHighlights[0].question).toBe("Game 2 fresh prompt");
      expect(summary!.roundHighlights[0].winners[0].imageUrl).toBe(
        "https://cdn.example.com/game2-fresh.webp"
      );
    });
  });

  describe("getUserRecentGames & getPlatformStats", () => {
    it("returns authenticated user's finished games ordered newest-first with real placement", async () => {
      const t = convexTest(schema);

      const { userId, roomIds } = await t.run(async (ctx) => {
        const uid = await ctx.db.insert("users", {
          displayName: "MainPlayer",
          username: "mainplayer",
          onboardingCompleted: true,
          gamesPlayed: 2,
          gamesWon: 1,
          totalScore: 250,
        });
        const rivalId = await ctx.db.insert("users", {
          displayName: "RivalPlayer",
          username: "rivalplayer",
          onboardingCompleted: true,
        });

        const baseSettings = {
          maxPlayers: 8,
          roundsPerGame: 3,
          timePerRound: 60,
          isPrivate: false,
          allowLateJoin: false,
        };

        // Older finished room: MainPlayer 2nd place (100 vs 200)
        const r1 = await ctx.db.insert("rooms", {
          code: "OLD001",
          name: "Old Room",
          hostId: uid,
          status: "finished",
          settings: baseSettings,
          createdAt: 1_000,
          finishedAt: 2_000,
        });
        await ctx.db.insert("players", {
          roomId: r1,
          userId: uid,
          status: "connected",
          isHost: true,
          score: 100,
          joinedAt: 1_000,
          lastSeenAt: 2_000,
        });
        await ctx.db.insert("players", {
          roomId: r1,
          userId: rivalId,
          status: "connected",
          isHost: false,
          score: 200,
          joinedAt: 1_000,
          lastSeenAt: 2_000,
        });

        // Newer finished room: MainPlayer tied 1st place (150 vs 150)
        const r2 = await ctx.db.insert("rooms", {
          code: "NEW002",
          name: "Newer Room",
          hostId: rivalId,
          status: "finished",
          settings: baseSettings,
          createdAt: 3_000,
          finishedAt: 5_000,
        });
        await ctx.db.insert("players", {
          roomId: r2,
          userId: uid,
          status: "connected",
          isHost: false,
          score: 150,
          joinedAt: 3_000,
          lastSeenAt: 5_000,
        });
        await ctx.db.insert("players", {
          roomId: r2,
          userId: rivalId,
          status: "connected",
          isHost: true,
          score: 150,
          joinedAt: 3_000,
          lastSeenAt: 5_000,
        });

        // Active waiting room (must NOT appear in recent finished games)
        const r3 = await ctx.db.insert("rooms", {
          code: "ACT003",
          name: "Active Lobby",
          hostId: uid,
          status: "waiting",
          settings: baseSettings,
          createdAt: 6_000,
        });
        await ctx.db.insert("players", {
          roomId: r3,
          userId: uid,
          status: "connected",
          isHost: true,
          score: 0,
          joinedAt: 6_000,
          lastSeenAt: 6_000,
        });

        // Add 2 valid generated images + 1 error image to verify getPlatformStats
        const card = await ctx.db.insert("questionCards", {
          text: "Test card",
          isActive: true,
        });
        const round = await ctx.db.insert("rounds", {
          roomId: r2,
          roundNumber: 1,
          questionCardId: card,
          status: "complete",
          startedAt: 3_500,
          endedAt: 4_500,
        });
        const p2Players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", r2))
          .collect();
        const prompt = await ctx.db.insert("prompts", {
          roundId: round,
          playerId: p2Players[0]._id,
          text: "Cool image",
          submittedAt: 3_600,
        });
        await ctx.db.insert("generatedImages", {
          promptId: prompt,
          imageUrl: "https://cdn.example.com/1.webp",
          generatedAt: 3_700,
        });
        await ctx.db.insert("generatedImages", {
          promptId: prompt,
          imageUrl: "https://cdn.example.com/2.webp",
          generatedAt: 3_800,
        });
        await ctx.db.insert("generatedImages", {
          promptId: prompt,
          imageUrl: "/placeholder.svg?text=err",
          error: "failed",
          generatedAt: 3_900,
        });

        return { userId: uid, roomIds: [r1, r2, r3] as Id<"rooms">[] };
      });

      // Unauthenticated returns []
      const anonRecent = await t.query(api.rooms.state.getUserRecentGames, {});
      expect(anonRecent).toEqual([]);

      // Authenticated returns newest finished game first
      const recent = await t
        .withIdentity({ subject: userId })
        .query(api.rooms.state.getUserRecentGames, {});

      expect(recent).toEqual([
        {
          roomId: roomIds[1],
          roomName: "Newer Room",
          roomCode: "NEW002",
          finishedAt: 5_000,
          playerCount: 2,
          placement: 1,
          score: 150,
        },
        {
          roomId: roomIds[0],
          roomName: "Old Room",
          roomCode: "OLD001",
          finishedAt: 2_000,
          playerCount: 2,
          placement: 2,
          score: 100,
        },
      ]);

      // Platform stats are public and reflect real counts
      const stats = await t.query(api.rooms.state.getPlatformStats, {});
      expect(stats).toEqual({
        gamesPlayed: 2,
        activeRooms: 1,
        imagesGenerated: 2,
      });
    });
  });
});
