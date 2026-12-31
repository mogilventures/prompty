import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { questionCardData, type QuestionCardCategory } from "../admin";
import type { Id } from "../_generated/dataModel";

function asUser(t: ReturnType<typeof convexTest>, userId: Id<"users">) {
  // Matches @convex-dev/auth TOKEN_SUB_CLAIM_DIVIDER ("|") format: "<userId>|<sessionId>"
  return t.withIdentity({ subject: `${userId}|test_session` });
}

describe("Guest Join, Host-Only Room Creation & Curated Prompts", () => {
  describe("setupGuestProfile", () => {
    it("sets displayName and completes guest onboarding with trimmed input", async () => {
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
      const result = await guestClient.mutation(api.users.setupGuestProfile, {
        displayName: "  Pixel Wizard  ",
      });

      expect(result).toEqual({ displayName: "Pixel Wizard" });

      const updatedUser = await t.run(async (ctx) => ctx.db.get(guestUserId));
      expect(updatedUser?.displayName).toBe("Pixel Wizard");
      expect(updatedUser?.onboardingCompleted).toBe(true);
      expect(updatedUser?.isAnonymous).toBe(true);
      expect(updatedUser?.isNewUser).toBe(false);
      expect(updatedUser?.lastActiveAt).toBeTypeOf("number");
    });

    it("rejects nicknames shorter than 2 chars or longer than 24 chars", async () => {
      const t = convexTest(schema);
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          onboardingCompleted: false,
        })
      );
      const guestClient = asUser(t, guestUserId);

      await expect(
        guestClient.mutation(api.users.setupGuestProfile, { displayName: "   " })
      ).rejects.toThrow("Nickname must be between 2 and 24 characters");

      await expect(
        guestClient.mutation(api.users.setupGuestProfile, { displayName: " A " })
      ).rejects.toThrow("Nickname must be between 2 and 24 characters");

      await expect(
        guestClient.mutation(api.users.setupGuestProfile, {
          displayName: "A".repeat(25),
        })
      ).rejects.toThrow("Nickname must be between 2 and 24 characters");
    });

    it("rejects non-anonymous host accounts", async () => {
      const t = convexTest(schema);
      const hostUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "host@example.com",
          username: "hostuser",
          displayName: "Host User",
          isAnonymous: false,
          onboardingCompleted: true,
        })
      );
      const hostClient = asUser(t, hostUserId);

      await expect(
        hostClient.mutation(api.users.setupGuestProfile, {
          displayName: "Sneaky Guest",
        })
      ).rejects.toThrow("Only guest accounts can use guest profile setup");
    });

    it("rejects legacy email accounts where isAnonymous is undefined", async () => {
      const t = convexTest(schema);
      const legacyUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "legacy@example.com",
          username: "legacyhost",
          displayName: "Legacy Host",
          onboardingCompleted: true,
        })
      );
      const legacyClient = asUser(t, legacyUserId);

      await expect(
        legacyClient.mutation(api.users.setupGuestProfile, {
          displayName: "Accidental Downgrade",
        })
      ).rejects.toThrow("Only guest accounts can use guest profile setup");

      const stillHost = await t.run(async (ctx) => ctx.db.get(legacyUserId));
      expect(stillHost?.isAnonymous).toBeUndefined();
      expect(stillHost?.displayName).toBe("Legacy Host");
    });

    it("blocks anonymous guests from claiming host usernames via updateUsername or completeOnboarding", async () => {
      const t = convexTest(schema);
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          onboardingCompleted: false,
        })
      );
      const guestClient = asUser(t, guestUserId);

      await expect(
        guestClient.mutation(api.users.updateUsername, { username: "squatter" })
      ).rejects.toThrow("Guest accounts cannot set a host username");

      await expect(
        guestClient.mutation(api.users.completeOnboarding, {
          username: "squatter",
          displayName: "Squatter",
        })
      ).rejects.toThrow("Guest accounts cannot complete host onboarding");
    });
  });

  describe("host transfer guard", () => {
    it("closes the waiting room instead of transferring host to an anonymous guest", async () => {
      const t = convexTest(schema);
      const { hostId, guestId } = await t.run(async (ctx) => {
        const hostId = await ctx.db.insert("users", {
          email: "host@example.com",
          username: "roomhost",
          displayName: "Room Host",
          isAnonymous: false,
          onboardingCompleted: true,
        });
        const guestId = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Party Guest",
          onboardingCompleted: true,
        });
        return { hostId, guestId };
      });

      const hostClient = asUser(t, hostId);
      const guestClient = asUser(t, guestId);
      const { roomId, code } = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Host Guard Room",
      });
      await guestClient.mutation(api.rooms.join.joinRoom, { code });

      await hostClient.mutation(api.rooms.players.leaveRoom, { roomId });

      const room = await t.run(async (ctx) => ctx.db.get(roomId));
      expect(room?.status).toBe("finished");
      expect(room?.hostId).toBe(hostId);
    });
  });

  describe("host-only room creation guard", () => {
    it("blocks anonymous guests from creating a room", async () => {
      const t = convexTest(schema);
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Party Guest",
          onboardingCompleted: true,
          isNewUser: false,
        })
      );
      const guestClient = asUser(t, guestUserId);

      await expect(
        guestClient.mutation(api.rooms.create.createRoom, {
          name: "Unauthorized Room",
        })
      ).rejects.toThrow("Please sign in with email to host a room.");
    });

    it("allows email-authenticated hosts to create a room", async () => {
      const t = convexTest(schema);
      const hostUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "host@example.com",
          username: "partyhost",
          displayName: "Party Host",
          isAnonymous: false,
          onboardingCompleted: true,
        })
      );
      const hostClient = asUser(t, hostUserId);

      const created = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Friday Night Prompty",
      });

      expect(created.roomId).toBeDefined();
      expect(created.code).toHaveLength(6);
    });
  });

  describe("guest room join & public room preview", () => {
    it("exposes only non-sensitive preview data via getRoomPreviewByCode", async () => {
      const t = convexTest(schema);
      const hostUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "secret-host@example.com",
          username: "secret_host",
          displayName: "Host",
          isAnonymous: false,
          onboardingCompleted: true,
        })
      );

      const hostClient = asUser(t, hostUserId);
      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Design Team Icebreaker",
          settings: { maxPlayers: 2 },
        }
      );

      // Missing code returns exists: false
      const missing = await t.query(api.rooms.join.getRoomPreviewByCode, {
        code: "ZZZZZZ",
      });
      expect(missing).toEqual({ exists: false });

      // Existing code works case-insensitively without authentication
      const preview = await t.query(api.rooms.join.getRoomPreviewByCode, {
        code: ` ${code.toLowerCase()} `,
      });
      expect(preview).toEqual({
        exists: true,
        roomName: "Design Team Icebreaker",
        status: "waiting",
        playerCount: 1,
        maxPlayers: 2,
        isFull: false,
        allowLateJoin: true,
      });
      // Ensure no sensitive user fields leak into the preview object
      expect(Object.keys(preview)).not.toContain("hostId");
      expect(Object.keys(preview)).not.toContain("email");
      expect(Object.keys(preview)).not.toContain("players");

      // Add a kicked player and confirm kicked players don't inflate playerCount
      await t.run(async (ctx) => {
        const kickedUserId = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Kicked Player",
          onboardingCompleted: true,
        });
        await ctx.db.insert("players", {
          roomId,
          userId: kickedUserId,
          status: "kicked",
          isHost: false,
          score: 0,
          joinedAt: Date.now(),
          lastSeenAt: Date.now(),
        });
      });

      const afterKickPreview = await t.query(
        api.rooms.join.getRoomPreviewByCode,
        { code }
      );
      expect(afterKickPreview).toMatchObject({
        exists: true,
        playerCount: 1,
        isFull: false,
      });
    });

    it("lets an anonymous guest set a nickname, join a room, and display cleanly in room & game state", async () => {
      const t = convexTest(schema);
      const hostUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "host@example.com",
          username: "host1",
          displayName: "Host One",
          isAnonymous: false,
          onboardingCompleted: true,
        })
      );
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          onboardingCompleted: false,
          isNewUser: true,
        })
      );

      const hostClient = asUser(t, hostUserId);
      const guestClient = asUser(t, guestUserId);

      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createRoom,
        { name: "Living Room Party", settings: { maxPlayers: 2 } }
      );

      // Guest without nickname cannot join yet
      await expect(
        guestClient.mutation(api.rooms.join.joinRoom, { code })
      ).rejects.toThrow("Please set a nickname before joining a room");

      // Guest picks nickname and joins using lowercase code
      await guestClient.mutation(api.users.setupGuestProfile, {
        displayName: "Disco Potato",
      });
      const joinResult = await guestClient.mutation(api.rooms.join.joinRoom, {
        code: code.toLowerCase(),
      });
      expect(joinResult).toEqual({ roomId, success: true });

      // Room preview now reports full (2/2)
      const fullPreview = await t.query(api.rooms.join.getRoomPreviewByCode, {
        code,
      });
      expect(fullPreview).toMatchObject({
        exists: true,
        playerCount: 2,
        maxPlayers: 2,
        isFull: true,
      });

      // Room state displays guest's displayName and marks isHost: false for guest
      const roomState = await guestClient.query(api.rooms.state.getRoomState, {
        roomId,
      });
      expect(roomState?.isHost).toBe(false);
      expect(roomState?.canStart).toBe(true);
      const guestInRoom = roomState?.players.find(
        (p) => p.userId === guestUserId
      );
      expect(guestInRoom?.displayName).toBe("Disco Potato");
      expect(guestInRoom?.isHost).toBe(false);

      // Game state also displays guest's displayName
      const gameState = await guestClient.query(api.game.state.getGameState, {
        roomId,
      });
      const guestInGame = gameState?.players.find(
        (p) => p.displayName === "Disco Potato"
      );
      expect(guestInGame).toBeDefined();

      // A third guest is rejected because the room is full
      const extraGuestId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Late Guest",
          onboardingCompleted: true,
        })
      );
      await expect(
        asUser(t, extraGuestId).mutation(api.rooms.join.joinRoom, { code })
      ).rejects.toThrow("Room is full");
    });
  });

  describe("200+ curated prompts & idempotent seeding", () => {
    it("contains 200+ unique prompts across all 6 party categories (35+ each)", () => {
      const expectedCategories: QuestionCardCategory[] = [
        "funny",
        "creative",
        "absurd",
        "work_safe",
        "action",
        "object",
      ];

      expect(questionCardData.length).toBeGreaterThanOrEqual(210);

      const normalizedTexts = questionCardData.map((c) =>
        c.text.trim().toLowerCase()
      );
      expect(new Set(normalizedTexts).size).toBe(questionCardData.length);

      for (const category of expectedCategories) {
        const count = questionCardData.filter(
          (c) => c.category === category
        ).length;
        expect(count).toBeGreaterThanOrEqual(35);
      }
    });

    it("seeds idempotently on an empty DB and on a DB with existing legacy cards", async () => {
      const t = convexTest(schema);

      // Pre-seed a subset of original cards (including one with different casing/whitespace
      // and one legacy "conceptual" card not in the new set)
      await t.run(async (ctx) => {
        await ctx.db.insert("questionCards", {
          text: "Security camera footage of",
          category: "funny",
          difficulty: 1,
          isActive: true,
        });
        await ctx.db.insert("questionCards", {
          text: "  draw a superhero who  ",
          category: "creative",
          difficulty: 1,
          isActive: true,
        });
        await ctx.db.insert("questionCards", {
          text: "Represent the feeling of",
          category: "conceptual",
          difficulty: 2,
          isActive: true,
        });
      });

      // First seed inserts all missing cards without duplicating existing ones
      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const afterFirstSeed = await t.run(async (ctx) =>
        ctx.db.query("questionCards").collect()
      );
      // 1 legacy conceptual card + all curated cards
      expect(afterFirstSeed.length).toBe(questionCardData.length + 1);

      const normalizedAfterFirst = afterFirstSeed.map((c) =>
        c.text.trim().toLowerCase()
      );
      expect(new Set(normalizedAfterFirst).size).toBe(afterFirstSeed.length);

      // Second seed is a pure no-op
      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const afterSecondSeed = await t.run(async (ctx) =>
        ctx.db.query("questionCards").collect()
      );
      expect(afterSecondSeed.length).toBe(afterFirstSeed.length);
    });

    it("requires host authentication on public seedQuestionCards mutation", async () => {
      const t = convexTest(schema);

      // Unauthenticated caller rejected
      await expect(
        t.mutation(api.admin.seedQuestionCards, {})
      ).rejects.toThrow("Not authenticated");

      // Anonymous guest rejected
      const guestUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Guest",
          onboardingCompleted: true,
        })
      );
      await expect(
        asUser(t, guestUserId).mutation(api.admin.seedQuestionCards, {})
      ).rejects.toThrow("Host authentication required");

      // Authenticated email host succeeds
      const hostUserId = await t.run(async (ctx) =>
        ctx.db.insert("users", {
          email: "admin@example.com",
          username: "adminhost",
          displayName: "Admin Host",
          isAnonymous: false,
          onboardingCompleted: true,
        })
      );
      await asUser(t, hostUserId).mutation(api.admin.seedQuestionCards, {});

      const seeded = await t.run(async (ctx) =>
        ctx.db.query("questionCards").collect()
      );
      expect(seeded.length).toBe(questionCardData.length);
    });
  });
});
