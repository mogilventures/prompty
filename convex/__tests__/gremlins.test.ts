import { convexTest } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import type { Id } from "../_generated/dataModel";
import {
  GREMLIN_PERSONAS,
  SOLO_MAX_ROUNDS,
  clampSoloBotCount,
  generateGremlinPrompt,
  selectGremlinVoteImageId,
} from "../lib/gremlins";
import { getUtcDayKey } from "../lib/quota";

function asUser(t: ReturnType<typeof convexTest>, userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|test_session` });
}

describe("AI Gremlins, Solo Instant Play, Hot-Swap & Public Recap", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-07-01T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("gremlin pure helpers", () => {
    it("exposes 3 clearly labeled personas and clamps bot count to [2, 3]", () => {
      expect(GREMLIN_PERSONAS).toHaveLength(3);
      expect(GREMLIN_PERSONAS.map((p) => p.name)).toEqual([
        "Literal Larry",
        "Chaos Gremlin",
        "Corporate Chad",
      ]);
      for (const persona of GREMLIN_PERSONAS) {
        expect(persona.badgeLabel).toContain("BOT");
      }

      expect(clampSoloBotCount(undefined)).toBe(3);
      expect(clampSoloBotCount(1)).toBe(2);
      expect(clampSoloBotCount(2)).toBe(2);
      expect(clampSoloBotCount(3)).toBe(3);
      expect(clampSoloBotCount(8)).toBe(3);
    });

    it("generates deterministic, distinct, bounded prompts across all 3 personas", () => {
      const question = "The worst possible thing to bring to a first date";
      const prompts = GREMLIN_PERSONAS.map((p) =>
        generateGremlinPrompt(p.id, question, 1)
      );

      expect(new Set(prompts).size).toBe(3);
      for (const prompt of prompts) {
        expect(prompt.length).toBeGreaterThanOrEqual(3);
        expect(prompt.length).toBeLessThanOrEqual(200);
        expect(prompt.toLowerCase()).toContain("first date");
      }

      expect(generateGremlinPrompt("chaos-gremlin", question, 1)).toBe(
        prompts[1]
      );
    });

    it("never votes for the bot's own image and returns null when no other candidates exist", () => {
      const selfOnly = selectGremlinVoteImageId({
        botPlayerId: "bot_1",
        personaId: "chaos-gremlin",
        roundSeed: 1,
        candidates: [
          { imageId: "img_self", authorPlayerId: "bot_1", promptText: "Raccoon chaos" },
        ],
      });
      expect(selfOnly).toBeNull();

      const chosen = selectGremlinVoteImageId({
        botPlayerId: "bot_1",
        personaId: "corporate-chad",
        roundSeed: 1,
        candidates: [
          { imageId: "img_self", authorPlayerId: "bot_1", promptText: "Q4 synergy chart" },
          { imageId: "img_human", authorPlayerId: "human_1", promptText: "Office meeting synergy chart" },
          { imageId: "img_bot2", authorPlayerId: "bot_2", promptText: "Beige carpet" },
        ],
      });
      expect(chosen).not.toBeNull();
      expect(chosen).not.toBe("img_self");
    });
  });

  describe("createSoloRoom & 2-round cap for anonymous guests", () => {
    it("lets an anonymous guest create a 2-round solo room with visibly-labeled bots and blocks bypasses", async () => {
      const t = convexTest(schema);
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          onboardingCompleted: false,
          isNewUser: true,
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
        })
      );

      const guestClient = asUser(t, guestUserId);
      const created = await guestClient.mutation(api.rooms.create.createSoloRoom, {
        displayName: "Night Owl",
        botCount: 3,
        categories: ["funny", "absurd"],
        autoStart: false,
      });

      expect(created.autoStarted).toBe(false);
      expect(created.code).toHaveLength(6);

      const roomState = await guestClient.query(api.rooms.state.getRoomState, {
        roomId: created.roomId,
      });
      expect(roomState).not.toBeNull();
      expect(roomState?.room.isSolo).toBe(true);
      expect(roomState?.room.settings.roundsPerGame).toBe(SOLO_MAX_ROUNDS);
      expect(roomState?.room.settings.categories).toEqual(["funny", "absurd"]);
      expect(roomState?.canStart).toBe(true);

      const bots = roomState?.players.filter((p) => p.isBot === true) ?? [];
      const humans = roomState?.players.filter((p) => p.isBot !== true) ?? [];
      expect(bots).toHaveLength(3);
      expect(humans).toHaveLength(1);
      expect(humans[0].displayName).toBe("Night Owl");

      await expect(
        guestClient.mutation(api.rooms.settings.updateRoomSettings, {
          roomId: created.roomId,
          settings: { roundsPerGame: 5 },
        })
      ).rejects.toThrow(`Anonymous solo games are capped at ${SOLO_MAX_ROUNDS} rounds`);

      const publicRooms = await t.query(api.rooms.state.getPublicRooms, {});
      expect(publicRooms.some((r) => r._id === created.roomId)).toBe(false);

      await t.run(async (ctx) => {
        await ctx.db.patch(created.roomId, {
          status: "finished",
          finishedAt: Date.now(),
        });
      });

      await expect(
        guestClient.mutation(api.game.playAgain, { roomId: created.roomId })
      ).rejects.toThrow(
        "Your gremlins want a rematch — sign in with email to host full games with friends."
      );
    });
  });

  describe("solo rooms under revenue quotas and funnel events", () => {
    async function setupGuestSolo(autoStart: boolean, guestSoloUsed: number) {
      const t = convexTest(schema);
      const guestUserId = await t.run((ctx) =>
        ctx.db.insert("users", { isAnonymous: true })
      );
      const guest = asUser(t, guestUserId);
      const { roomId } = await guest.mutation(
        api.rooms.create.createSoloRoom,
        {
          autoStart,
          attribution: { anonId: "solo-anon-id", source: "recap" },
        }
      );
      await t.run(async (ctx) => {
        const questionCardId = await ctx.db.insert("questionCards", {
          text: "Card",
          isActive: true,
        });
        const roundId = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 99,
          questionCardId,
          status: "complete",
          startedAt: 0,
        });
        const otherHostId = await ctx.db.insert("users", {});
        const spend = async (count: number, isGuestSolo?: true) => {
          for (let i = 0; i < count; i++) {
            await ctx.db.insert("generationLedger", {
              dayKey: getUtcDayKey(Date.now()),
              hostUserId: otherHostId,
              roomId,
              roundId,
              provider: "fal",
              model: "fal/flux-schnell",
              estimatedCostUsd: 0.003,
              cacheHit: false,
              isGuestSolo,
              status: "succeeded",
              createdAt: Date.now(),
            });
          }
        };
        await spend(5);
        await spend(guestSoloUsed, true);
      });
      return { t, guest, roomId };
    }

    beforeEach(() => {
      vi.stubEnv("DAILY_GLOBAL_IMAGE_LIMIT", "5");
      vi.stubEnv("DAILY_GUEST_SOLO_IMAGE_LIMIT", "10");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("starts a guest 2-round solo game when only the authenticated free pool is exhausted", async () => {
      const { guest, roomId } = await setupGuestSolo(false, 2);
      expect(await guest.mutation(api.game.startGame, { roomId })).toEqual({
        ok: true,
      });
    });

    it("blocks a guest solo start on the guest pool and keeps the lobby open", async () => {
      const { t, guest, roomId } = await setupGuestSolo(false, 3);
      expect(
        await guest.mutation(api.game.startGame, { roomId })
      ).toMatchObject({
        ok: false,
        error: {
          code: "QUOTA_EXCEEDED",
          reason: "guest_solo_daily_limit",
          requiredImages: 8,
          remainingImages: 7,
        },
      });
      const room = await t.run((ctx) => ctx.db.get(roomId));
      expect(room?.status).toBe("waiting");
    });

    it("gives an auto-started solo game a game id and attributed funnel events", async () => {
      const { t, roomId } = await setupGuestSolo(true, 0);
      await t.mutation(internal.game.endGame, { roomId });

      const { room, events } = await t.run(async (ctx) => ({
        room: await ctx.db.get(roomId),
        events: await ctx.db
          .query("events")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect(),
      }));
      expect(room?.currentGameId).toBeDefined();
      expect(events.map(({ name, gameId }) => ({ name, gameId }))).toEqual([
        { name: "room_created", gameId: room?.currentGameId },
        { name: "game_started", gameId: room?.currentGameId },
        { name: "game_completed", gameId: room?.currentGameId },
      ]);
      expect(events[0]).toMatchObject({
        anonId: "solo-anon-id",
        source: "recap",
      });
    });
  });

  describe("hot-swap real humans into solo rooms", () => {
    it("replaces a bot seat in waiting lobby and mid-game when a real human joins", async () => {
      const t = convexTest(schema);
      const { hostGuestId, friend1Id, friend2Id } = await t.run(async (ctx) => {
        const hostGuestId = await ctx.db.insert("users", {
          isAnonymous: true,
          onboardingCompleted: false,
        });
        const friend1Id = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Friend One",
          onboardingCompleted: true,
        });
        const friend2Id = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Friend Two",
          onboardingCompleted: true,
        });
        return { hostGuestId, friend1Id, friend2Id };
      });

      const hostClient = asUser(t, hostGuestId);
      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, autoStart: false }
      );

      const previewBefore = await t.query(api.rooms.join.getRoomPreviewByCode, {
        code,
      });
      expect(previewBefore).toMatchObject({
        exists: true,
        isSolo: true,
        isFull: false,
        playerCount: 3,
      });

      const friend1Client = asUser(t, friend1Id);
      await friend1Client.mutation(api.rooms.join.joinRoom, { code });

      const stateAfterLobbySwap = await hostClient.query(
        api.rooms.state.getRoomState,
        { roomId }
      );
      expect(stateAfterLobbySwap?.players).toHaveLength(3);
      expect(
        stateAfterLobbySwap?.players.filter((p) => p.isBot === true)
      ).toHaveLength(1);
      expect(
        stateAfterLobbySwap?.players.filter((p) => p.isBot !== true)
      ).toHaveLength(2);

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, { status: "playing", currentRound: 1 });
      });

      const friend2Client = asUser(t, friend2Id);
      await friend2Client.mutation(api.rooms.join.joinRoom, { code });

      const stateAfterMidGameSwap = await hostClient.query(
        api.rooms.state.getRoomState,
        { roomId }
      );
      expect(
        stateAfterMidGameSwap?.players.filter((p) => p.isBot === true)
      ).toHaveLength(0);
      expect(
        stateAfterMidGameSwap?.players.filter((p) => p.isBot !== true)
      ).toHaveLength(3);
    });
  });

  describe("bot prompt & voting automation and public game recap", () => {
    it("auto-submits bot prompts, casts valid bot votes, and serves sanitized public recap without auth", async () => {
      const t = convexTest(schema);
      const guestUserId = await t.run(async (ctx) => {
        await ctx.db.insert("questionCards", {
          text: "Best pet for an astronaut",
          category: "funny",
          isActive: true,
        });
        return await ctx.db.insert("users", {
          email: "private-never-leak@example.com",
          username: "solo_tester",
          displayName: "Solo Tester",
          isAnonymous: false,
          onboardingCompleted: true,
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
        });
      });

      const playerClient = asUser(t, guestUserId);
      const { roomId } = await playerClient.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, categories: ["funny"], autoStart: false }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });
      await t.mutation(internal.game.initializeGame, { roomId });

      const unfinishedRecap = await t.query(api.game.getPublicGameRecap, {
        roomId,
      });
      expect(unfinishedRecap).toBeNull();

      const invalidIdRecap = await t.query(api.game.getPublicGameRecap, {
        roomId: "not_a_valid_convex_id",
      });
      expect(invalidIdRecap).toBeNull();

      vi.advanceTimersByTime(3_000);
      await playerClient.mutation(api.game.submitPrompt, {
        roomId,
        prompt: "A golden retriever floating in a tiny jetpack",
      });

      const round1 = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room_and_number", (q) =>
            q.eq("roomId", roomId).eq("roundNumber", 1)
          )
          .unique()
      );
      expect(round1).not.toBeNull();

      const roundPrompts = await t.run(async (ctx) =>
        ctx.db
          .query("prompts")
          .withIndex("by_round", (q) => q.eq("roundId", round1!._id))
          .collect()
      );
      expect(roundPrompts).toHaveLength(3);

      const botImages: Id<"generatedImages">[] = [];
      await t.run(async (ctx) => {
        await ctx.db.patch(round1!._id, {
          status: "voting",
          phaseEndTime: Date.now() + 45_000,
        });
        const humanPlayer = await ctx.db
          .query("players")
          .withIndex("by_room_and_user", (q) =>
            q.eq("roomId", roomId).eq("userId", guestUserId)
          )
          .unique();

        for (const prompt of roundPrompts) {
          const imgId = await ctx.db.insert("generatedImages", {
            promptId: prompt._id,
            imageUrl: `https://example.com/${prompt._id}.webp`,
            generatedAt: Date.now(),
          });
          if (prompt.playerId !== humanPlayer!._id) {
            botImages.push(imgId);
          }
        }
      });

      vi.advanceTimersByTime(2_000);
      await playerClient.mutation(api.game.submitVote, {
        roomId,
        imageId: botImages[0],
      });

      const roundVotes = await t.run(async (ctx) =>
        ctx.db
          .query("votes")
          .withIndex("by_round", (q) => q.eq("roundId", round1!._id))
          .collect()
      );
      expect(roundVotes).toHaveLength(3);

      for (const vote of roundVotes) {
        const img = await t.run(async (ctx) => ctx.db.get(vote.imageId));
        const prompt = await t.run(async (ctx) => ctx.db.get(img!.promptId));
        expect(prompt!.playerId).not.toBe(vote.voterId);
      }

      await t.mutation(internal.game.calculateScores, { roundId: round1!._id });
      await t.run(async (ctx) => {
        await ctx.db.patch(round1!._id, {
          status: "complete",
          endedAt: Date.now(),
        });
      });
      await t.mutation(internal.game.endGame, { roomId });

      const publicRecap = await t.query(api.game.getPublicGameRecap, { roomId });
      expect(publicRecap).not.toBeNull();
      expect(publicRecap?.recapId).toBeDefined();
      expect("roomId" in publicRecap!).toBe(false);
      expect(publicRecap?.isSolo).toBe(true);
      expect(publicRecap?.isPrivate).toBe(true);
      expect(publicRecap?.roomCode).toBeUndefined();
      expect(publicRecap?.promptPackCategories).toEqual(["funny"]);
      expect(publicRecap?.sampleQuestion).toBe("Best pet for an astronaut");
      expect(publicRecap?.podium).toHaveLength(3);
      expect(publicRecap?.roundHighlights).toHaveLength(1);
      expect(publicRecap?.roundHighlights[0].winners.length).toBeGreaterThan(0);

      const serialized = JSON.stringify(publicRecap);
      expect(serialized).not.toContain("private-never-leak@example.com");
      expect(serialized).not.toContain("email");
      expect(serialized).not.toContain("hostId");
      expect(serialized).not.toContain("userId");

      const roomDoc = await t.run(async (ctx) => ctx.db.get(roomId));
      expect(serialized).not.toContain(roomDoc!.code);

      const botUsersAfter = await t.run(async (ctx) => {
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        const botPlayers = players.filter((p) => p.isBot === true);
        return await Promise.all(botPlayers.map((b) => ctx.db.get(b.userId)));
      });
      for (const botUser of botUsersAfter) {
        expect(botUser?.gamesPlayed).toBe(0);
      }
    });
  });

  describe("review blocker regressions", () => {
    it("Blocker 1: enforces 1 free solo room per anonymous guest and isolates guest-solo daily image quota from paid hosts", async () => {
      const t = convexTest(schema);
      const { guest1Id, guest2Id, paidHostId, cardId } = await t.run(
        async (ctx) => {
          const cardId = await ctx.db.insert("questionCards", {
            text: "Most dramatic houseplant",
            category: "funny",
            isActive: true,
          });
          const guest1Id = await ctx.db.insert("users", {
            isAnonymous: true,
            onboardingCompleted: false,
            isNewUser: true,
          });
          const guest2Id = await ctx.db.insert("users", {
            isAnonymous: true,
            onboardingCompleted: false,
            isNewUser: true,
          });
          const paidHostId = await ctx.db.insert("users", {
            email: "host@example.com",
            username: "paid_host",
            displayName: "Paid Host",
            isAnonymous: false,
            onboardingCompleted: true,
          });
          await ctx.db.insert("hostEntitlements", {
            userId: paidHostId,
            plan: "host_pass",
            dailyImageLimit: 100,
            creditBalance: 0,
            expiresAt: Date.now() + 86_400_000,
            updatedAt: Date.now(),
          });
          return { guest1Id, guest2Id, paidHostId, cardId };
        }
      );

      const guest1Client = asUser(t, guest1Id);
      const firstSolo = await guest1Client.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, autoStart: false }
      );

      const secondSoloAttempt = await guest1Client.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, autoStart: false }
      );
      expect(secondSoloAttempt.roomId).toBe(firstSolo.roomId);
      expect(secondSoloAttempt.code).toBe(firstSolo.code);

      await t.run(async (ctx) => {
        await ctx.db.patch(firstSolo.roomId, {
          status: "finished",
          finishedAt: Date.now(),
        });
      });

      await expect(
        guest1Client.mutation(api.rooms.create.createSoloRoom, {
          botCount: 2,
          autoStart: false,
        })
      ).rejects.toThrow("Sign in with email to host more games");

      const guest2Client = asUser(t, guest2Id);
      const guest2Solo = await guest2Client.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, autoStart: false }
      );

      const paidClient = asUser(t, paidHostId);
      const paidRoom = await paidClient.mutation(api.rooms.create.createRoom, {
        name: "Paid Host Room",
      });

      const { guestRoundId, guestPrompts, paidRoundId, paidPrompts } =
        await t.run(async (ctx) => {
          const guestPlayer = await ctx.db
            .query("players")
            .withIndex("by_room_and_user", (q) =>
              q.eq("roomId", guest2Solo.roomId).eq("userId", guest2Id)
            )
            .unique();
          const paidPlayer = await ctx.db
            .query("players")
            .withIndex("by_room_and_user", (q) =>
              q.eq("roomId", paidRoom.roomId).eq("userId", paidHostId)
            )
            .unique();

          const guestRoundId = await ctx.db.insert("rounds", {
            roomId: guest2Solo.roomId,
            roundNumber: 1,
            questionCardId: cardId,
            status: "generating",
            startedAt: Date.now(),
          });
          const gP1 = await ctx.db.insert("prompts", {
            roundId: guestRoundId,
            playerId: guestPlayer!._id,
            text: "Guest prompt 1",
            submittedAt: Date.now(),
          });
          const gP2 = await ctx.db.insert("prompts", {
            roundId: guestRoundId,
            playerId: guestPlayer!._id,
            text: "Guest prompt 2",
            submittedAt: Date.now(),
          });
          const gP3 = await ctx.db.insert("prompts", {
            roundId: guestRoundId,
            playerId: guestPlayer!._id,
            text: "Guest prompt 3",
            submittedAt: Date.now(),
          });

          const paidRoundId = await ctx.db.insert("rounds", {
            roomId: paidRoom.roomId,
            roundNumber: 1,
            questionCardId: cardId,
            status: "generating",
            startedAt: Date.now(),
          });
          const pP1 = await ctx.db.insert("prompts", {
            roundId: paidRoundId,
            playerId: paidPlayer!._id,
            text: "Paid prompt 1",
            submittedAt: Date.now(),
          });

          return {
            guestRoundId,
            guestPrompts: [gP1, gP2, gP3],
            paidRoundId,
            paidPrompts: [pP1],
          };
        });

      const dayKey = "2025-07-01";
      const guestReservations = await t.mutation(
        internal.game.reserveGenerationSlots,
        {
          dayKey,
          hostUserId: guest2Id,
          roomId: guest2Solo.roomId,
          roundId: guestRoundId,
          provider: "fal",
          model: "fal/flux-schnell",
          promptIds: guestPrompts,
          dailyGlobalImageLimit: 2,
          dailyPaidGlobalImageLimit: 2,
          dailyHostImageLimit: 30,
          dailyGuestSoloImageLimit: 2,
          now: Date.now(),
        }
      );

      expect(guestReservations.map((r) => r.allowed)).toEqual([
        true,
        true,
        false,
      ]);
      expect(guestReservations[2].error).toContain("Daily free solo game");

      const usage = await t.query(internal.game.getQuotaUsageAndEntitlement, {
        hostUserId: paidHostId,
        dayKey,
      });
      expect(usage.guestSoloUsedToday).toBe(2);
      expect(usage.globalUsedToday).toBe(0);

      const paidReservations = await t.mutation(
        internal.game.reserveGenerationSlots,
        {
          dayKey,
          hostUserId: paidHostId,
          roomId: paidRoom.roomId,
          roundId: paidRoundId,
          provider: "fal",
          model: "fal/flux-schnell",
          promptIds: paidPrompts,
          dailyGlobalImageLimit: 2,
          dailyPaidGlobalImageLimit: 2,
          dailyHostImageLimit: 30,
          dailyGuestSoloImageLimit: 2,
          now: Date.now(),
        }
      );
      expect(paidReservations[0].allowed).toBe(true);
    });

    it("Blocker 2: persists immutable gameRecaps snapshot across playAgain and hides roomCode for private rooms", async () => {
      const t = convexTest(schema);
      const { hostId, guestId, card1Id, card2Id } = await t.run(async (ctx) => {
        const card1Id = await ctx.db.insert("questionCards", {
          text: "Match 1 Question",
          category: "funny",
          isActive: true,
        });
        const card2Id = await ctx.db.insert("questionCards", {
          text: "Match 2 Question",
          category: "funny",
          isActive: true,
        });
        const hostId = await ctx.db.insert("users", {
          email: "host2@example.com",
          username: "host2",
          displayName: "Host Two",
          isAnonymous: false,
          onboardingCompleted: true,
        });
        const guestId = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Guest Buddy",
          onboardingCompleted: true,
        });
        return { hostId, guestId, card1Id, card2Id };
      });

      const hostClient = asUser(t, hostId);
      const guestClient = asUser(t, guestId);

      const publicRoom = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Public Party",
        settings: { isPrivate: false, roundsPerGame: 1 },
      });
      await guestClient.mutation(api.rooms.join.joinRoom, {
        code: publicRoom.code,
      });

      const privateRoom = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Secret Party",
          settings: { isPrivate: true, roundsPerGame: 1 },
        }
      );

      await t.run(async (ctx) => {
        const start1 = Date.now() - 60_000;
        await ctx.db.patch(publicRoom.roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: start1,
        });
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", publicRoom.roomId))
          .collect();
        const hostPlayer = players.find((p) => p.userId === hostId)!;
        const guestPlayer = players.find((p) => p.userId === guestId)!;
        await ctx.db.patch(hostPlayer._id, { score: 110 });
        await ctx.db.patch(guestPlayer._id, { score: 10 });

        const round1 = await ctx.db.insert("rounds", {
          roomId: publicRoom.roomId,
          roundNumber: 1,
          questionCardId: card1Id,
          status: "complete",
          startedAt: start1 + 1_000,
          endedAt: Date.now() - 1_000,
        });
        const p1 = await ctx.db.insert("prompts", {
          roundId: round1,
          playerId: hostPlayer._id,
          text: "Match 1 iconic prompt",
          submittedAt: start1 + 2_000,
        });
        const img1 = await ctx.db.insert("generatedImages", {
          promptId: p1,
          imageUrl: "https://example.com/match1.webp",
          generatedAt: start1 + 5_000,
        });
        await ctx.db.insert("votes", {
          roundId: round1,
          voterId: guestPlayer._id,
          imageId: img1,
          submittedAt: start1 + 10_000,
        });

        await ctx.db.patch(privateRoom.roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: start1,
        });
      });

      await t.mutation(internal.game.endGame, { roomId: publicRoom.roomId });
      await t.mutation(internal.game.endGame, { roomId: privateRoom.roomId });

      const privateRecap = await t.query(api.game.getPublicGameRecap, {
        roomId: privateRoom.roomId,
      });
      expect(privateRecap).not.toBeNull();
      expect(privateRecap?.isPrivate).toBe(true);
      expect(privateRecap?.roomCode).toBeUndefined();
      expect(JSON.stringify(privateRecap)).not.toContain(privateRoom.code);

      const summaryBeforeRematch = await hostClient.query(
        api.game.getGameSummary,
        { roomId: publicRoom.roomId }
      );
      expect(summaryBeforeRematch?.recapId).toBeDefined();
      const match1RecapId = summaryBeforeRematch!.recapId!;

      const publicRecapBefore = await t.query(api.game.getPublicGameRecap, {
        recapId: match1RecapId,
      });
      expect(publicRecapBefore?.roomCode).toBe(publicRoom.code);
      expect(publicRecapBefore?.winner?.displayName).toBe("Host Two");
      expect(publicRecapBefore?.roundHighlights[0].winners[0].promptText).toBe(
        "Match 1 iconic prompt"
      );

      await hostClient.mutation(api.game.playAgain, {
        roomId: publicRoom.roomId,
      });

      const recapByIdAfterPlayAgain = await t.query(
        api.game.getPublicGameRecap,
        { recapId: match1RecapId }
      );
      expect(recapByIdAfterPlayAgain).not.toBeNull();
      expect(recapByIdAfterPlayAgain?.winner?.displayName).toBe("Host Two");
      expect(recapByIdAfterPlayAgain?.podium[0].score).toBe(110);
      expect(
        recapByIdAfterPlayAgain?.roundHighlights[0].winners[0].promptText
      ).toBe("Match 1 iconic prompt");

      const recapByRoomAfterPlayAgain = await t.query(
        api.game.getPublicGameRecap,
        { roomId: publicRoom.roomId }
      );
      expect(recapByRoomAfterPlayAgain?.recapId).toBe(match1RecapId);
      expect(recapByRoomAfterPlayAgain?.podium[0].score).toBe(110);

      await t.run(async (ctx) => {
        const start2 = Date.now() + 10_000;
        await ctx.db.patch(publicRoom.roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: start2,
        });
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", publicRoom.roomId))
          .collect();
        const hostPlayer = players.find((p) => p.userId === hostId)!;
        const guestPlayer = players.find((p) => p.userId === guestId)!;
        await ctx.db.patch(guestPlayer._id, { score: 110 });
        await ctx.db.patch(hostPlayer._id, { score: 10 });

        const round2 = await ctx.db.insert("rounds", {
          roomId: publicRoom.roomId,
          roundNumber: 1,
          questionCardId: card2Id,
          status: "complete",
          startedAt: start2 + 1_000,
          endedAt: start2 + 5_000,
        });
        const p2 = await ctx.db.insert("prompts", {
          roundId: round2,
          playerId: guestPlayer._id,
          text: "Match 2 new prompt",
          submittedAt: start2 + 2_000,
        });
        const img2 = await ctx.db.insert("generatedImages", {
          promptId: p2,
          imageUrl: "https://example.com/match2.webp",
          generatedAt: start2 + 3_000,
        });
        await ctx.db.insert("votes", {
          roundId: round2,
          voterId: hostPlayer._id,
          imageId: img2,
          submittedAt: start2 + 4_000,
        });
      });

      await t.mutation(internal.game.endGame, { roomId: publicRoom.roomId });

      const originalMatch1Recap = await t.query(api.game.getPublicGameRecap, {
        recapId: match1RecapId,
      });
      expect(originalMatch1Recap?.winner?.displayName).toBe("Host Two");
      expect(
        originalMatch1Recap?.roundHighlights[0].winners[0].promptText
      ).toBe("Match 1 iconic prompt");

      const latestRoomRecap = await t.query(api.game.getPublicGameRecap, {
        roomId: publicRoom.roomId,
      });
      expect(latestRoomRecap?.recapId).not.toBe(match1RecapId);
      expect(latestRoomRecap?.winner?.displayName).toBe("Guest Buddy");
    });

    it("Blocker 3a: human voting at 0.6s into voting transitions cleanly without deadlocking", async () => {
      const t = convexTest(schema);
      const guestId = await t.run(async (ctx) => {
        await ctx.db.insert("questionCards", {
          text: "Fastest vote test",
          category: "funny",
          isActive: true,
        });
        return await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Quick Voter",
          onboardingCompleted: true,
        });
      });

      const client = asUser(t, guestId);
      const { roomId } = await client.mutation(api.rooms.create.createSoloRoom, {
        botCount: 2,
        categories: ["funny"],
        autoStart: false,
      });

      const { roundId, botImageId } = await t.run(async (ctx) => {
        const card = await ctx.db.query("questionCards").first();
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        const human = players.find((p) => p.isBot !== true)!;
        const bots = players.filter((p) => p.isBot === true);

        await ctx.db.patch(roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: Date.now(),
        });
        const roundId = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: card!._id,
          status: "generating",
          startedAt: Date.now(),
          phaseEndTime: Date.now() + 30_000,
        });

        let botImageId!: Id<"generatedImages">;
        for (const player of [human, ...bots]) {
          const promptId = await ctx.db.insert("prompts", {
            roundId,
            playerId: player._id,
            text: `Prompt by ${player._id}`,
            submittedAt: Date.now(),
          });
          const imgId = await ctx.db.insert("generatedImages", {
            promptId,
            imageUrl: `https://example.com/${player._id}.webp`,
            generatedAt: Date.now(),
          });
          if (player.isBot === true && !botImageId) {
            botImageId = imgId;
          }
        }
        return { roundId, botImageId };
      });

      await t.mutation(internal.game.transitionPhase, {
        roundId,
        expectedStatus: "generating",
      });

      vi.advanceTimersByTime(0);
      await t.finishInProgressScheduledFunctions();

      vi.advanceTimersByTime(600);
      await client.mutation(api.game.submitVote, {
        roomId,
        imageId: botImageId,
      });

      vi.advanceTimersByTime(0);
      await t.finishInProgressScheduledFunctions();

      const roundRightAfterVote = await t.run(async (ctx) => ctx.db.get(roundId));
      expect(roundRightAfterVote?.status).toBe("voting");
      expect(roundRightAfterVote?.scheduledTransitionId).toBeDefined();

      vi.advanceTimersByTime(600);
      await t.finishInProgressScheduledFunctions();

      const roundAfter = await t.run(async (ctx) => ctx.db.get(roundId));
      expect(roundAfter?.status).toBe("results");
    });

    it("Blocker 3b: only human disconnecting during generation transitions out of voting cleanly without deadlocking", async () => {
      const t = convexTest(schema);
      const guestId = await t.run(async (ctx) => {
        await ctx.db.insert("questionCards", {
          text: "Human disconnect test",
          category: "funny",
          isActive: true,
        });
        return await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Leaving Human",
          onboardingCompleted: true,
        });
      });

      const client = asUser(t, guestId);
      const { roomId } = await client.mutation(api.rooms.create.createSoloRoom, {
        botCount: 2,
        categories: ["funny"],
        autoStart: false,
      });

      const roundId = await t.run(async (ctx) => {
        const card = await ctx.db.query("questionCards").first();
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        const human = players.find((p) => p.isBot !== true)!;
        const bots = players.filter((p) => p.isBot === true);

        await ctx.db.patch(human._id, { status: "disconnected" });
        await ctx.db.patch(roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: Date.now(),
        });

        const roundId = await ctx.db.insert("rounds", {
          roomId,
          roundNumber: 1,
          questionCardId: card!._id,
          status: "generating",
          startedAt: Date.now(),
          phaseEndTime: Date.now() + 30_000,
        });

        for (const bot of bots) {
          const promptId = await ctx.db.insert("prompts", {
            roundId,
            playerId: bot._id,
            text: `Bot prompt ${bot._id}`,
            submittedAt: Date.now(),
          });
          await ctx.db.insert("generatedImages", {
            promptId,
            imageUrl: `https://example.com/${bot._id}.webp`,
            generatedAt: Date.now(),
          });
        }
        return roundId;
      });

      await t.mutation(internal.game.transitionPhase, {
        roundId,
        expectedStatus: "generating",
      });

      vi.advanceTimersByTime(0);
      await t.finishInProgressScheduledFunctions();
      vi.advanceTimersByTime(0);
      await t.finishInProgressScheduledFunctions();

      const roundAtT0 = await t.run(async (ctx) => ctx.db.get(roundId));
      expect(roundAtT0?.status).toBe("voting");
      expect(roundAtT0?.scheduledTransitionId).toBeDefined();

      vi.advanceTimersByTime(1_050);
      await t.finishInProgressScheduledFunctions();

      const roundAfter = await t.run(async (ctx) => ctx.db.get(roundId));
      expect(roundAfter?.status).toBe("results");
    });

    it("Blocker 3c: bots never vote for error placeholders and round advances when only 1 bot has a valid image", async () => {
      const t = convexTest(schema);
      const guestId = await t.run(async (ctx) => {
        await ctx.db.insert("questionCards", {
          text: "Error placeholder test",
          category: "funny",
          isActive: true,
        });
        return await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Only Valid Tester",
          onboardingCompleted: true,
        });
      });

      const client = asUser(t, guestId);
      const { roomId } = await client.mutation(api.rooms.create.createSoloRoom, {
        botCount: 2,
        categories: ["funny"],
        autoStart: false,
      });

      const { roundId, validBotImgId, validBotPlayerId, errorImgIds } =
        await t.run(async (ctx) => {
          const card = await ctx.db.query("questionCards").first();
          const players = await ctx.db
            .query("players")
            .withIndex("by_room", (q) => q.eq("roomId", roomId))
            .collect();
          const human = players.find((p) => p.isBot !== true)!;
          const bots = players.filter((p) => p.isBot === true);

          await ctx.db.patch(roomId, {
            status: "playing",
            currentRound: 1,
            startedAt: Date.now(),
          });
          const roundId = await ctx.db.insert("rounds", {
            roomId,
            roundNumber: 1,
            questionCardId: card!._id,
            status: "voting",
            startedAt: Date.now(),
            phaseEndTime: Date.now() + 45_000,
          });

          const humanPromptId = await ctx.db.insert("prompts", {
            roundId,
            playerId: human._id,
            text: "Human failed prompt",
            submittedAt: Date.now(),
          });
          const humanErrImg = await ctx.db.insert("generatedImages", {
            promptId: humanPromptId,
            imageUrl: "/placeholder.svg?text=Error",
            error: "Provider timeout",
            generatedAt: Date.now(),
          });

          const bot0PromptId = await ctx.db.insert("prompts", {
            roundId,
            playerId: bots[0]._id,
            text: "Bot 0 valid prompt",
            submittedAt: Date.now(),
          });
          const validBotImgId = await ctx.db.insert("generatedImages", {
            promptId: bot0PromptId,
            imageUrl: "https://example.com/valid-bot0.webp",
            generatedAt: Date.now(),
          });

          const bot1PromptId = await ctx.db.insert("prompts", {
            roundId,
            playerId: bots[1]._id,
            text: "Bot 1 placeholder prompt",
            submittedAt: Date.now(),
          });
          const bot1ErrImg = await ctx.db.insert("generatedImages", {
            promptId: bot1PromptId,
            imageUrl: "/placeholder.svg?text=Timeout",
            generatedAt: Date.now(),
          });

          return {
            roundId,
            validBotImgId,
            validBotPlayerId: bots[0]._id,
            errorImgIds: [humanErrImg, bot1ErrImg],
          };
        });

      await t.mutation(internal.game.castGremlinVotes, { roundId });

      const votesAfterBots = await t.run(async (ctx) =>
        ctx.db
          .query("votes")
          .withIndex("by_round", (q) => q.eq("roundId", roundId))
          .collect()
      );
      expect(votesAfterBots).toHaveLength(1);
      expect(votesAfterBots[0].imageId).toBe(validBotImgId);
      expect(votesAfterBots[0].voterId).not.toBe(validBotPlayerId);
      for (const vote of votesAfterBots) {
        expect(errorImgIds).not.toContain(vote.imageId);
      }

      vi.advanceTimersByTime(1_200);
      await client.mutation(api.game.submitVote, {
        roomId,
        imageId: validBotImgId,
      });

      await t.finishAllScheduledFunctions(() => {
        vi.advanceTimersByTime(1_000);
      });

      const roundAfter = await t.run(async (ctx) => ctx.db.get(roundId));
      expect(roundAfter?.status).not.toBe("voting");
      expect(["results", "complete"]).toContain(roundAfter?.status);
    });

    it("enforces maxPlayers on bot hot-swap and excludes swapped-out disconnected bots from getUserRecentGames", async () => {
      const t = convexTest(schema);
      const { hostId, friend1Id, friend2Id, friend3Id } = await t.run(
        async (ctx) => {
          const hostId = await ctx.db.insert("users", {
            email: "maxp@example.com",
            username: "maxp_host",
            displayName: "MaxP Host",
            isAnonymous: false,
            onboardingCompleted: true,
          });
          const friend1Id = await ctx.db.insert("users", {
            isAnonymous: true,
            displayName: "Friend 1",
            onboardingCompleted: true,
          });
          const friend2Id = await ctx.db.insert("users", {
            isAnonymous: true,
            displayName: "Friend 2",
            onboardingCompleted: true,
          });
          const friend3Id = await ctx.db.insert("users", {
            isAnonymous: true,
            displayName: "Friend 3",
            onboardingCompleted: true,
          });
          return { hostId, friend1Id, friend2Id, friend3Id };
        }
      );

      const hostClient = asUser(t, hostId);
      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createSoloRoom,
        { botCount: 2, autoStart: false }
      );

      await t.run(async (ctx) => {
        const room = await ctx.db.get(roomId);
        await ctx.db.patch(roomId, {
          status: "playing",
          currentRound: 1,
          settings: { ...room!.settings, maxPlayers: 2 },
        });
      });

      const previewFull = await t.query(api.rooms.join.getRoomPreviewByCode, {
        code,
      });
      expect(previewFull).toMatchObject({ exists: true, isFull: true });

      await expect(
        asUser(t, friend1Id).mutation(api.rooms.join.joinRoom, { code })
      ).rejects.toThrow("Room is full");

      await t.run(async (ctx) => {
        const room = await ctx.db.get(roomId);
        await ctx.db.patch(roomId, {
          settings: { ...room!.settings, maxPlayers: 3 },
        });
      });

      await asUser(t, friend1Id).mutation(api.rooms.join.joinRoom, { code });
      await asUser(t, friend2Id).mutation(api.rooms.join.joinRoom, { code });

      await expect(
        asUser(t, friend3Id).mutation(api.rooms.join.joinRoom, { code })
      ).rejects.toThrow("Room is full");

      await t.run(async (ctx) => {
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        for (const p of players) {
          if (p.isBot === true && p.status === "disconnected") {
            await ctx.db.patch(p._id, { score: 500 });
          } else if (p.userId === hostId) {
            await ctx.db.patch(p._id, { score: 150 });
          }
        }
        await ctx.db.patch(roomId, {
          status: "finished",
          finishedAt: Date.now(),
        });
      });

      const recentGames = await hostClient.query(
        api.rooms.state.getUserRecentGames,
        {}
      );
      expect(recentGames).toHaveLength(1);
      expect(recentGames[0].playerCount).toBe(3);
      expect(recentGames[0].placement).toBe(1);
    });

    it("never exposes roomId or private roomCode in getPublicGameRecap (stored or fallback)", async () => {
      const t = convexTest(schema);
      const { hostId, cardId } = await t.run(async (ctx) => {
        const cardId = await ctx.db.insert("questionCards", {
          text: "Secret room prompt",
          category: "funny",
          isActive: true,
        });
        const hostId = await ctx.db.insert("users", {
          isAnonymous: false,
          displayName: "Private Host",
          email: "private-host@example.com",
          onboardingCompleted: true,
        });
        return { hostId, cardId };
      });

      const hostClient = asUser(t, hostId);
      const privateRoom = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Secret Lounge",
        settings: {
          maxPlayers: 4,
          roundsPerGame: 1,
          isPrivate: true,
        },
      });

      await t.run(async (ctx) => {
        const players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", privateRoom.roomId))
          .collect();
        const hostPlayer = players[0]!;
        await ctx.db.patch(hostPlayer._id, { score: 100 });

        const startAt = Date.now();
        const roundId = await ctx.db.insert("rounds", {
          roomId: privateRoom.roomId,
          roundNumber: 1,
          questionCardId: cardId,
          status: "complete",
          startedAt: startAt,
          endedAt: startAt + 5_000,
        });
        const promptId = await ctx.db.insert("prompts", {
          roundId,
          playerId: hostPlayer._id,
          text: "A secret cat in a trench coat",
          submittedAt: startAt + 1_000,
        });
        const imageId = await ctx.db.insert("generatedImages", {
          promptId,
          imageUrl: "https://example.com/secret-cat.webp",
          generatedAt: startAt + 2_000,
        });
        await ctx.db.insert("votes", {
          roundId,
          voterId: hostPlayer._id,
          imageId,
          submittedAt: startAt + 3_000,
        });
        await ctx.db.patch(privateRoom.roomId, {
          status: "playing",
          currentRound: 1,
          startedAt: startAt,
        });
      });

      await t.mutation(internal.game.endGame, { roomId: privateRoom.roomId });

      const summary = await hostClient.query(api.game.getGameSummary, {
        roomId: privateRoom.roomId,
      });
      expect(summary?.recapId).toBeDefined();

      const storedRecap = await t.query(api.game.getPublicGameRecap, {
        recapId: summary!.recapId!,
      });
      expect(storedRecap).not.toBeNull();
      expect("roomId" in storedRecap!).toBe(false);
      expect(storedRecap?.isPrivate).toBe(true);
      expect(storedRecap?.roomCode).toBeUndefined();
      const storedSerialized = JSON.stringify(storedRecap);
      expect(storedSerialized).not.toContain(privateRoom.roomId);
      expect(storedSerialized).not.toContain(privateRoom.code);

      await t.run(async (ctx) => {
        await ctx.db.delete(summary!.recapId!);
      });

      const fallbackRecap = await t.query(api.game.getPublicGameRecap, {
        roomId: privateRoom.roomId,
      });
      expect(fallbackRecap).not.toBeNull();
      expect("roomId" in fallbackRecap!).toBe(false);
      expect(fallbackRecap?.isPrivate).toBe(true);
      expect(fallbackRecap?.roomCode).toBeUndefined();
      const fallbackSerialized = JSON.stringify(fallbackRecap);
      expect(fallbackSerialized).not.toContain(privateRoom.roomId);
      expect(fallbackSerialized).not.toContain(privateRoom.code);
    });
  });
});
