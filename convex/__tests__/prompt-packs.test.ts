import { convexTest } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import type { Id } from "../_generated/dataModel";
import {
  filterCardsByCategories,
  parsePromptPackCategories,
  PROMPT_PACK_CATEGORIES,
} from "../lib/promptPacks";

function asUser(t: ReturnType<typeof convexTest>, userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|test_session` });
}

async function createHostAndGuest(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const hostId = await ctx.db.insert("users", {
      email: "host@example.com",
      username: "packhost",
      displayName: "Pack Host",
      isAnonymous: false,
      onboardingCompleted: true,
    });
    const guestId = await ctx.db.insert("users", {
      isAnonymous: true,
      displayName: "Guest Player",
      onboardingCompleted: true,
    });
    return { hostId, guestId };
  });
}

describe("Prompt Packs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("pure prompt pack helpers", () => {
    it("parses, validates, and deduplicates categories", () => {
      const valid = parsePromptPackCategories(["work_safe", "funny", "work_safe"]);
      expect(valid).toEqual({ ok: true, categories: ["work_safe", "funny"] });

      const empty = parsePromptPackCategories([]);
      expect(empty).toEqual({ ok: true, categories: [] });

      const invalid = parsePromptPackCategories(["funny", "spicy_invalid", "nope"]);
      expect(invalid).toEqual({
        ok: false,
        invalidCategories: ["spicy_invalid", "nope"],
      });
    });

    it("filters cards by selected categories and falls back cleanly on empty or zero matches", () => {
      const cards = [
        { id: "1", category: "funny" },
        { id: "2", category: "work_safe" },
        { id: "3", category: "absurd" },
        { id: "4", category: undefined },
      ];

      expect(filterCardsByCategories(cards, ["work_safe"])).toEqual([
        { id: "2", category: "work_safe" },
      ]);
      expect(filterCardsByCategories(cards, ["funny", "absurd"])).toEqual([
        { id: "1", category: "funny" },
        { id: "3", category: "absurd" },
      ]);
      expect(filterCardsByCategories(cards, [])).toEqual(cards);
      expect(filterCardsByCategories(cards, undefined)).toEqual(cards);
      expect(filterCardsByCategories(cards, ["object"])).toEqual(cards);
    });
  });

  describe("updateRoomSettings & createRoom category validation", () => {
    it("persists valid prompt pack selections and exposes them via getRoomState", async () => {
      const t = convexTest(schema);
      const { hostId } = await createHostAndGuest(t);
      const hostClient = asUser(t, hostId);

      const { roomId } = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Office Icebreaker",
        settings: { categories: ["work_safe"] },
      });

      const initialState = await hostClient.query(api.rooms.state.getRoomState, {
        roomId,
      });
      expect(initialState?.room.settings.categories).toEqual(["work_safe"]);

      // Update with duplicates -> stored deduplicated
      await hostClient.mutation(api.rooms.settings.updateRoomSettings, {
        roomId,
        settings: { categories: ["funny", "absurd", "funny"] },
      });

      const updatedState = await hostClient.query(api.rooms.state.getRoomState, {
        roomId,
      });
      expect(updatedState?.room.settings.categories).toEqual(["funny", "absurd"]);

      // Clear selection back to All Packs
      await hostClient.mutation(api.rooms.settings.updateRoomSettings, {
        roomId,
        settings: { categories: [] },
      });

      const clearedState = await hostClient.query(api.rooms.state.getRoomState, {
        roomId,
      });
      expect(clearedState?.room.settings.categories).toEqual([]);
    });

    it("rejects unknown prompt pack categories in both createRoom and updateRoomSettings", async () => {
      const t = convexTest(schema);
      const { hostId } = await createHostAndGuest(t);
      const hostClient = asUser(t, hostId);

      await expect(
        hostClient.mutation(api.rooms.create.createRoom, {
          name: "Bad Pack Room",
          settings: { categories: ["not_a_real_pack"] },
        })
      ).rejects.toThrow("Invalid prompt pack category: not_a_real_pack");

      const { roomId } = await hostClient.mutation(api.rooms.create.createRoom, {
        name: "Valid Room",
      });

      await expect(
        hostClient.mutation(api.rooms.settings.updateRoomSettings, {
          roomId,
          settings: { categories: ["work_safe", "bogus_pack"] },
        })
      ).rejects.toThrow("Invalid prompt pack category: bogus_pack");
    });
  });

  describe("round question card selection", () => {
    it("draws exclusively from selected packs in initializeGame and startNextRound without repeats", async () => {
      const t = convexTest(schema);
      const { hostId, guestId } = await createHostAndGuest(t);
      const hostClient = asUser(t, hostId);
      const guestClient = asUser(t, guestId);

      // Seed curated 216 cards across all 6 categories
      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Work-Safe Only Room",
          settings: { roundsPerGame: 5, categories: ["work_safe"] },
        }
      );
      await guestClient.mutation(api.rooms.join.joinRoom, { code });

      // Simulate game start state + initializeGame directly so we inspect exact card choices
      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });

      await t.mutation(internal.game.initializeGame, { roomId });

      // Advance through rounds 2..5
      for (let roundNum = 2; roundNum <= 5; roundNum++) {
        await t.mutation(internal.game.startNextRound, { roomId });
      }

      const roundsWithCards = await t.run(async (ctx) => {
        const rounds = await ctx.db
          .query("rounds")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        return Promise.all(
          rounds.map(async (round) => ({
            roundNumber: round.roundNumber,
            card: await ctx.db.get(round.questionCardId),
          }))
        );
      });

      expect(roundsWithCards).toHaveLength(5);
      const seenCardIds = new Set<string>();
      for (const entry of roundsWithCards) {
        expect(entry.card).not.toBeNull();
        expect(entry.card?.category).toBe("work_safe");
        seenCardIds.add(entry.card!._id);
      }
      // Every round got a distinct card from the work_safe pack
      expect(seenCardIds.size).toBe(5);
    });

    it("falls back to all active cards when room categories is empty or has no matching cards", async () => {
      const t = convexTest(schema);
      const { hostId } = await createHostAndGuest(t);
      const hostClient = asUser(t, hostId);

      // Insert only "funny" cards
      const funnyCardIds = await t.run(async (ctx) => {
        const id1 = await ctx.db.insert("questionCards", {
          text: "Funny prompt 1",
          category: "funny",
          isActive: true,
        });
        const id2 = await ctx.db.insert("questionCards", {
          text: "Funny prompt 2",
          category: "funny",
          isActive: true,
        });
        return [id1, id2];
      });

      // Room 1: empty categories -> All Packs
      const { roomId: allPacksRoomId } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "All Packs Room",
          settings: { categories: [] },
        }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(allPacksRoomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });

      await t.mutation(internal.game.initializeGame, { roomId: allPacksRoomId });

      const round1 = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room_and_number", (q) =>
            q.eq("roomId", allPacksRoomId).eq("roundNumber", 1)
          )
          .unique()
      );
      expect(round1).not.toBeNull();
      expect(funnyCardIds).toContain(round1!.questionCardId);

      // Room 2: selects "object" which currently has 0 cards -> falls back cleanly to active cards
      const { roomId: fallbackRoomId } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Zero-Match Fallback Room",
          settings: { categories: ["object"] },
        }
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(fallbackRoomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });

      await t.mutation(internal.game.initializeGame, { roomId: fallbackRoomId });

      const fallbackRound = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room_and_number", (q) =>
            q.eq("roomId", fallbackRoomId).eq("roundNumber", 1)
          )
          .unique()
      );
      expect(fallbackRound).not.toBeNull();
      expect(funnyCardIds).toContain(fallbackRound!.questionCardId);

      // Sanity check exported category tuple has all 6 expected packs
      expect(PROMPT_PACK_CATEGORIES).toHaveLength(6);
    });
  });
});
