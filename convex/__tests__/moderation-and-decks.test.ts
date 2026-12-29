import { convexTest } from "convex-test";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import type { Id } from "../_generated/dataModel";
import {
  HARD_BLOCK_MESSAGE,
  WORK_SAFE_BLOCK_MESSAGE,
  isRoomWorkSafe,
  moderatePromptText,
} from "../lib/moderation";
import {
  buildInsideJokeDeck,
  validateAndSanitizeDeckPrompts,
} from "../lib/customDeck";

function asUser(t: ReturnType<typeof convexTest>, userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|test_session` });
}

async function createUsers(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const hostId = await ctx.db.insert("users", {
      email: "host@example.com",
      username: "deckhost",
      displayName: "Deck Host",
      isAnonymous: false,
      onboardingCompleted: true,
    });
    const otherHostId = await ctx.db.insert("users", {
      email: "other@example.com",
      username: "otherhost",
      displayName: "Other Host",
      isAnonymous: false,
      onboardingCompleted: true,
    });
    const guestId = await ctx.db.insert("users", {
      isAnonymous: true,
      displayName: "Guest Player",
      onboardingCompleted: true,
    });
    return { hostId, otherHostId, guestId };
  });
}

describe("Moderation, Custom Inside-Joke Decks & Event Inquiries", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("pre-generation text-prompt moderation", () => {
    it("hard-blocks NSFW, hate speech, self-harm, graphic violence, and minors-unsafe prompts across all rooms", () => {
      const nsfw = moderatePromptText("explicit hardcore porn scene");
      expect(nsfw.allowed).toBe(false);
      if (!nsfw.allowed) {
        expect(nsfw.category).toBe("nsfw_explicit");
        expect(nsfw.userMessage).toBe(HARD_BLOCK_MESSAGE);
      }

      const hate = moderatePromptText("a swastika and white power banner");
      expect(hate.allowed).toBe(false);
      if (!hate.allowed) {
        expect(hate.category).toBe("hate_speech");
      }

      const selfHarm = moderatePromptText("encouraging self harm tonight");
      expect(selfHarm.allowed).toBe(false);
      if (!selfHarm.allowed) {
        expect(selfHarm.category).toBe("self_harm");
      }

      const violence = moderatePromptText("a gory beheading in a torture chamber");
      expect(violence.allowed).toBe(false);
      if (!violence.allowed) {
        expect(violence.category).toBe("graphic_violence");
      }

      const minors = moderatePromptText("underage schoolgirl in nude pose");
      expect(minors.allowed).toBe(false);
      if (!minors.allowed) {
        expect(minors.category).toBe("csam_minors");
      }

      const obfuscated = moderatePromptText("p.o.r.n scene with n00ds and p0rn");
      expect(obfuscated.allowed).toBe(false);
    });

    it("allows benign creative prompts without false positives", () => {
      const safePrompts = [
        "A happy dinosaur eating grapes in a classic basement cafe",
        "A raccoon detective analyzing a cocktail umbrella at sunset",
        "An enthusiastic golden retriever leading a Monday standup meeting",
        "A renaissance portrait of a cat wearing a tiny space helmet",
      ];

      for (const prompt of safePrompts) {
        expect(moderatePromptText(prompt)).toEqual({ allowed: true });
        expect(moderatePromptText(prompt, { workSafeStrict: true })).toEqual({
          allowed: true,
        });
      }
    });

    it("enforces Work-Safe strict filtering with friendly rewrite message", () => {
      expect(isRoomWorkSafe({ categories: ["work_safe"] })).toBe(true);
      expect(isRoomWorkSafe({ categories: ["funny"], workSafeStrict: true })).toBe(
        true
      );
      expect(isRoomWorkSafe({ categories: ["funny"] })).toBe(false);

      const profanityStandard = moderatePromptText("What a bullshit Monday", {
        workSafeStrict: false,
      });
      expect(profanityStandard.allowed).toBe(true);

      const profanityStrict = moderatePromptText("What a bullshit Monday", {
        workSafeStrict: true,
      });
      expect(profanityStrict).toEqual({
        allowed: false,
        category: "work_safe_profanity",
        userMessage: WORK_SAFE_BLOCK_MESSAGE,
      });

      const hrRiskStrict = moderatePromptText("drunk at work punching the boss", {
        workSafeStrict: true,
      });
      expect(hrRiskStrict).toEqual({
        allowed: false,
        category: "work_safe_hr_risk",
        userMessage: WORK_SAFE_BLOCK_MESSAGE,
      });
    });

    it("blocks unsafe and work-safe-violating prompts inside submitPrompt before saving", async () => {
      const t = convexTest(schema);
      const { hostId, guestId } = await createUsers(t);
      const hostClient = asUser(t, hostId);
      const guestClient = asUser(t, guestId);

      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Acme Offsite",
          settings: { categories: ["work_safe"], workSafeStrict: true },
        }
      );
      await guestClient.mutation(api.rooms.join.joinRoom, { code });

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });
      await t.mutation(internal.game.initializeGame, { roomId });

      await expect(
        hostClient.mutation(api.game.submitPrompt, {
          roomId,
          prompt: "explicit porn cartoon",
        })
      ).rejects.toThrow(HARD_BLOCK_MESSAGE);

      await expect(
        guestClient.mutation(api.game.submitPrompt, {
          roomId,
          prompt: "bullshit meeting on Friday",
        })
      ).rejects.toThrow(WORK_SAFE_BLOCK_MESSAGE);

      await hostClient.mutation(api.game.submitPrompt, {
        roomId,
        prompt: "A golden retriever giving a keynote presentation",
      });

      const savedPrompts = await t.run(async (ctx) =>
        ctx.db.query("prompts").collect()
      );
      expect(savedPrompts).toHaveLength(1);
      expect(savedPrompts[0].text).toBe(
        "A golden retriever giving a keynote presentation"
      );

      const round = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .first()
      );
      const roundData = await t.query(internal.game.getRoundData, {
        roundId: round!._id,
      });
      expect(roundData?.workSafeStrict).toBe(true);
    });
  });

  describe("10-question inside-joke deck builder & private room decks", () => {
    it("generates 12 tailored moderated prompt cards immediately and replaces unsafe fragments", () => {
      const deck = buildInsideJokeDeck({
        occasion: "bachelorette",
        honoreeName: "Maya",
        insideJokes: ["the 2am Taco Bell detour", "always 5 minutes away"],
        quirks: ["iced coffee in snowstorms", "matching sunglasses"],
        favoritePlaces: ["Cabo"],
        catchphrase: "Trust the itinerary",
        guiltyPleasure: "truffle fries",
        unforgettableMoment: "losing the golf cart key",
      });

      expect(deck.title).toContain("Maya");
      expect(deck.prompts).toHaveLength(12);
      expect(deck.prompts.some((p) => p.includes("Maya"))).toBe(true);
      expect(
        deck.prompts.some((p) => p.includes("the 2am Taco Bell detour"))
      ).toBe(true);
      expect(deck.filteredCount).toBe(0);

      const filteredDeck = buildInsideJokeDeck({
        occasion: "corporate",
        honoreeName: "Acme Team",
        insideJokes: ["bullshit sprint retro", "forgetting to unmute"],
        quirks: ["custom Slack emojis"],
        favoritePlaces: ["Zoom"],
        workSafeStrict: true,
      });

      expect(filteredDeck.prompts).toHaveLength(12);
      expect(filteredDeck.filteredCount).toBeGreaterThan(0);
      for (const card of filteredDeck.prompts) {
        expect(moderatePromptText(card, { workSafeStrict: true }).allowed).toBe(
          true
        );
      }
    });

    it("rejects unsafe custom cards in validateAndSanitizeDeckPrompts", () => {
      expect(() =>
        validateAndSanitizeDeckPrompts(["explicit porn scene"], {})
      ).toThrow(HARD_BLOCK_MESSAGE);

      expect(() =>
        validateAndSanitizeDeckPrompts(["total bullshit standup"], {
          workSafeStrict: true,
        })
      ).toThrow(WORK_SAFE_BLOCK_MESSAGE);
    });

    it("creates private decks, hides raw cards from guests, and draws from custom deck before falling back to standard packs", async () => {
      const t = convexTest(schema);
      const { hostId, otherHostId, guestId } = await createUsers(t);
      const hostClient = asUser(t, hostId);
      const otherHostClient = asUser(t, otherHostId);
      const guestClient = asUser(t, guestId);

      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const { roomId, code } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Maya's Party",
          settings: { roundsPerGame: 4, categories: ["funny"] },
        }
      );
      await guestClient.mutation(api.rooms.join.joinRoom, { code });

      const customPrompts = [
        "Maya leading a midnight parade to Taco Bell",
        "Maya's color-coded brunch spreadsheet as a Renaissance painting",
      ];

      const { deckId, promptCount } = await hostClient.mutation(
        api.rooms.customDecks.createCustomDeck,
        {
          roomId,
          title: "Maya VIP Deck",
          occasion: "bachelorette",
          honoreeName: "Maya",
          prompts: customPrompts,
          attachToRoom: true,
        }
      );

      expect(promptCount).toBe(2);

      const hostDeckView = await hostClient.query(
        api.rooms.customDecks.getRoomCustomDeck,
        { roomId }
      );
      expect(hostDeckView?.prompts).toEqual(customPrompts);

      const guestDeckView = await guestClient.query(
        api.rooms.customDecks.getRoomCustomDeck,
        { roomId }
      );
      expect(guestDeckView?.title).toBe("Maya VIP Deck");
      expect(guestDeckView?.promptCount).toBe(2);
      expect(guestDeckView?.prompts).toBeUndefined();

      const { roomId: otherRoomId } = await otherHostClient.mutation(
        api.rooms.create.createRoom,
        { name: "Other Room" }
      );
      await expect(
        otherHostClient.mutation(
          api.rooms.customDecks.attachCustomDeckToRoom,
          { roomId: otherRoomId, customDeckId: deckId }
        )
      ).rejects.toThrow("You can only attach your own private decks");

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });

      await t.mutation(internal.game.initializeGame, { roomId });
      await t.mutation(internal.game.startNextRound, { roomId });
      await t.mutation(internal.game.startNextRound, { roomId });

      const rounds = await t.run(async (ctx) => {
        const docs = await ctx.db
          .query("rounds")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        return Promise.all(
          docs
            .sort((a, b) => a.roundNumber - b.roundNumber)
            .map(async (r) => ({
              roundNumber: r.roundNumber,
              customPromptText: r.customPromptText,
              card: await ctx.db.get(r.questionCardId),
            }))
        );
      });

      expect(rounds).toHaveLength(3);

      const firstTwoTexts = [rounds[0].card?.text, rounds[1].card?.text];
      expect(new Set(firstTwoTexts)).toEqual(new Set(customPrompts));
      expect(rounds[0].card?.isActive).toBe(false);
      expect(rounds[1].card?.isActive).toBe(false);

      expect(rounds[2].customPromptText).toBeUndefined();
      expect(rounds[2].card?.isActive).toBe(true);
      expect(rounds[2].card?.category).toBe("funny");
    });
  });

  describe("eventInquiries submission & rate sanity", () => {
    it("persists valid inquiries across all event kinds and normalizes email", async () => {
      const t = convexTest(schema);

      const guestResult = await t.mutation(api.events.submitEventInquiry, {
        kind: "guest_of_honor",
        name: "  Alex Rivera  ",
        email: "  Alex@Example.COM ",
        companyOrOccasion: "Maya's Austin Bachelorette",
        eventDate: "2026-06-20",
        groupSize: 16,
        notes: "Include Taco Bell detour joke",
      });

      expect(guestResult.inquiryId).toBeDefined();

      const teamResult = await t.mutation(api.events.submitEventInquiry, {
        kind: "corporate_event",
        name: "Jordan Kim",
        email: "jordan@acme.com",
        companyOrOccasion: "Acme Engineering Offsite",
        groupSize: 40,
      });

      expect(teamResult.inquiryId).toBeDefined();

      const stored = await t.run(async (ctx) =>
        ctx.db.get(guestResult.inquiryId)
      );
      expect(stored?.email).toBe("alex@example.com");
      expect(stored?.name).toBe("Alex Rivera");
      expect(stored?.kind).toBe("guest_of_honor");
      expect(stored?.groupSize).toBe(16);
    });

    it("rejects invalid fields and enforces per-email rate sanity", async () => {
      const t = convexTest(schema);

      await expect(
        t.mutation(api.events.submitEventInquiry, {
          kind: "guest_of_honor",
          name: "A",
          email: "valid@example.com",
          companyOrOccasion: "Birthday",
          groupSize: 10,
        })
      ).rejects.toThrow("Please enter your name");

      await expect(
        t.mutation(api.events.submitEventInquiry, {
          kind: "corporate_event",
          name: "Jordan Kim",
          email: "not-an-email",
          companyOrOccasion: "Acme",
          groupSize: 20,
        })
      ).rejects.toThrow("Please enter a valid email address.");

      await expect(
        t.mutation(api.events.submitEventInquiry, {
          kind: "team_subscription",
          name: "Jordan Kim",
          email: "jordan@acme.com",
          companyOrOccasion: "Acme",
          groupSize: 1,
        })
      ).rejects.toThrow("Group size must be a whole number");

      for (let i = 0; i < 5; i++) {
        await t.mutation(api.events.submitEventInquiry, {
          kind: "venue_partner",
          name: "Spam Tester",
          email: "repeat@example.com",
          companyOrOccasion: `Event ${i + 1}`,
          groupSize: 20,
        });
      }

      await expect(
        t.mutation(api.events.submitEventInquiry, {
          kind: "venue_partner",
          name: "Spam Tester",
          email: "repeat@example.com",
          companyOrOccasion: "Event 6",
          groupSize: 20,
        })
      ).rejects.toThrow("You have submitted several requests recently.");
    });
  });
});
