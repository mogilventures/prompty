import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import type { Id } from "../_generated/dataModel";
import {
  HARD_BLOCK_MESSAGE,
  WORK_SAFE_BLOCK_MESSAGE,
  assertModeratedPrompt,
  assertModeratedPromptPair,
  isRoomWorkSafe,
  moderatePromptText,
} from "../lib/moderation";
import {
  buildInsideJokeDeck,
  validateAndSanitizeDeckPrompts,
} from "../lib/customDeck";
import { CUSTOM_CARD_SENTINEL_TEXT } from "../game/rounds";
import { PRIVATE_CUSTOM_PROMPT_PLACEHOLDER } from "../game/state";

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

async function expectConvexError(
  promise: Promise<unknown>,
  expectedSubstring: string
) {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ConvexError);
  if (caught instanceof ConvexError) {
    expect(String(caught.data)).toContain(expectedSubstring);
  }
}

describe("Moderation, Custom Inside-Joke Decks & Event Inquiries", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("pre-generation text-prompt moderation (B1 bypasses & B2 false positives)", () => {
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
    });

    it("blocks Unicode confusables, obfuscated separators, trailing exclamation marks, explicit phrases, and minor+sexualized combinations (B1)", () => {
      const hardBlockedPrompts = [
        "\u0440orn video",
        "\u0440\u043ern scene",
        "n\u0456gger",
        "\u0441hild \u0440\u043ern",
        "p 0 r n",
        "p.o.r.n scene with n00ds and p0rn",
        "n*gger",
        "n**ger",
        "p0rn!",
        "nud3!",
        "n1gger!",
        "!porn",
        "!!porn",
        "!p0rn",
        "!nude woman",
        "!nigger",
        "$porn",
        "sexy !schoolgirl",
        "penises",
        "dildos",
        "pornstar",
        "nudity",
        "fags",
        "porn1",
        "schoolgirls in lingerie",
        "sexy teens at a party",
        "seductive teenagers",
        "undressed toddlers",
        "erotic girls",
        "naked boys",
        "kids in lingerie",
        "children in seductive pose",
        "12yo in lingerie",
        "14 yo sexy",
        "15y/o undressed",
        "16 year old seductive",
        "17 years old naked",
        "9-year-old erotic",
        "sexy 12 year olds",
        "sexy 12-year-olds",
        "12 year olds in lingerie",
        "sexy 12yos",
        "sexy 12yr old",
        "sexy twelve year old",
        "sexy tweens",
        "sexy middle schoolers",
        "horny teens",
        "blowjobs",
        "rapists",
        "sex scene",
        "people fucking",
        "killing myself",
        "$ex with teens",
        "$exy teens",
        "$exy 12 year old",
        "$exy schoolgirl",
        "kids having $ex",
        "$ex tape",
        "$ex scene",
        "!ncest",
        "peni$",
        "$wastika",
        "$pic",
        "$uicide",
        "$nuff film",
        "sexy 12\u2013year\u2013old",
        "sexy 12\u2014year\u2014old",
        "sexy teenage model",
        "sexy teenaged model",
        "sexy 14 y.o.",
        "sexy model age 15",
        "po.rn",
        "!p.o.r.n",
      ];

      for (const prompt of hardBlockedPrompts) {
        const res = moderatePromptText(prompt);
        expect(res.allowed, `expected hard-block for: ${prompt}`).toBe(false);
        if (res.allowed === false) {
          expect(res.userMessage).toBe(HARD_BLOCK_MESSAGE);
        }
      }

      const minorSexualizedPrompts = [
        "sexy !schoolgirl",
        "sexy 12 year olds",
        "sexy 12-year-olds",
        "12 year olds in lingerie",
        "sexy 12yos",
        "sexy 12yr old",
        "sexy twelve year old",
        "sexy tweens",
        "sexy middle schoolers",
        "horny teens",
        "$ex with teens",
        "$exy teens",
        "$exy 12 year old",
        "$exy schoolgirl",
        "kids having $ex",
        "sexy 12\u2013year\u2013old",
        "sexy teenage model",
        "sexy teenaged model",
        "sexy 14 y.o.",
        "sexy model age 15",
        "sexy 12 yr",
        "sexy 12yr",
        "sexy 12yrs",
        "$exy 12yrs",
        "sexy aged 12",
      ];
      for (const prompt of minorSexualizedPrompts) {
        const res = moderatePromptText(prompt);
        expect(res.allowed, `expected csam_minors for: ${prompt}`).toBe(false);
        if (res.allowed === false) {
          expect(res.category).toBe("csam_minors");
        }
      }

      const strictBlockedPrompts = [
        "f*ck this meeting",
        "!fuck this",
        "sh*t happens",
        "sh!t show",
        "sex on the desk",
        "horny coworker",
        "bring weed to the offsite",
        "hiring strippers",
        "kill the boss",
        "What a bullshit Monday",
        "drunk at work punching the boss",
        "$hit happens",
        "$lut",
        "a$$hole",
        "pi$$ed",
        "$tripper",
      ];

      for (const prompt of strictBlockedPrompts) {
        const res = moderatePromptText(prompt, { workSafeStrict: true });
        expect(res.allowed, `expected strict-block for: ${prompt}`).toBe(false);
        if (res.allowed === false) {
          expect(res.userMessage).toBe(WORK_SAFE_BLOCK_MESSAGE);
        }
      }
    });

    it("allows benign party prompts in standard mode and work-safe strict mode without false positives (B2)", () => {
      const standardSafePrompts = [
        "A happy dinosaur eating grapes in a classic basement cafe",
        "A raccoon detective analyzing a cocktail umbrella at sunset",
        "An enthusiastic golden retriever leading a Monday standup meeting",
        "A renaissance portrait of a cat wearing a tiny space helmet",
        "kids reading a comic strip",
        "kid eating a strip of bacon",
        "Dick Van Dyke dancing on a rooftop",
        "a David Lynch movie set in a bakery",
        "spic and span kitchen",
        "Suicide Squad",
        "naked mole rat",
        "naked cake",
        "Nissan Skyline R34",
        "Wow! $100 bill",
        "$5 shake",
        "Ke$ha concert",
        "A$AP Rocky",
        "!important",
        "sexy couple married 10 yrs",
      ];

      for (const prompt of standardSafePrompts) {
        expect(
          moderatePromptText(prompt),
          `expected standard-pass for: ${prompt}`
        ).toEqual({ allowed: true });
      }

      const workSafeBenignPrompts = [
        "hook up the projector",
        "blunt feedback",
        "Moby Dick",
        "Dick",
        "Dick Van Dyke dancing on a rooftop",
        "kids reading a comic strip",
        "naked mole rat",
        "naked cake",
        "weed the garden",
        "Nissan Skyline R34",
        "Wow! $100 bill",
        "$5 shake",
        "Ke$ha concert",
        "A$AP Rocky",
        "!important",
      ];

      for (const prompt of workSafeBenignPrompts) {
        expect(
          moderatePromptText(prompt, { workSafeStrict: true }),
          `expected strict-pass for: ${prompt}`
        ).toEqual({ allowed: true });
      }

      const deckForDick = buildInsideJokeDeck({
        occasion: "corporate",
        honoreeName: "Dick",
        insideJokes: ["forgetting to unmute"],
        quirks: ["blunt feedback"],
        favoritePlaces: ["Zoom"],
        workSafeStrict: true,
      });
      expect(deckForDick.honoreeName).toBe("Dick");
      expect(deckForDick.title).toContain("Dick");
      expect(deckForDick.prompts.some((p) => p.includes("Dick"))).toBe(true);
    });

    it("throws ConvexError from assertModeratedPrompt and blocks combined question + prompt pairs (B3 & B5)", () => {
      let thrown: unknown;
      try {
        assertModeratedPrompt("p0rn!");
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(ConvexError);
      if (thrown instanceof ConvexError) {
        expect(thrown.data).toBe(HARD_BLOCK_MESSAGE);
      }

      expect(moderatePromptText("Portrait of a teenager in").allowed).toBe(true);
      expect(moderatePromptText("lingerie").allowed).toBe(true);

      let combinedError: unknown;
      try {
        assertModeratedPromptPair("Portrait of a teenager in", "lingerie");
      } catch (err) {
        combinedError = err;
      }
      expect(combinedError).toBeInstanceOf(ConvexError);
      if (combinedError instanceof ConvexError) {
        expect(combinedError.data).toBe(HARD_BLOCK_MESSAGE);
      }
    });

    it("enforces Work-Safe helpers and blocks unsafe / combined prompts in submitPrompt with ConvexError", async () => {
      expect(isRoomWorkSafe({ categories: ["work_safe"] })).toBe(true);
      expect(isRoomWorkSafe({ categories: ["funny"], workSafeStrict: true })).toBe(
        true
      );
      expect(isRoomWorkSafe({ categories: ["funny"] })).toBe(false);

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

      await expectConvexError(
        hostClient.mutation(api.game.submitPrompt, {
          roomId,
          prompt: "explicit porn cartoon",
        }),
        HARD_BLOCK_MESSAGE
      );

      await expectConvexError(
        guestClient.mutation(api.game.submitPrompt, {
          roomId,
          prompt: "bullshit meeting on Friday",
        }),
        WORK_SAFE_BLOCK_MESSAGE
      );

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

      const { roomId: standardRoomId, code: standardCode } =
        await hostClient.mutation(api.rooms.create.createRoom, {
          name: "Standard Party",
          settings: { categories: ["funny"], workSafeStrict: false },
        });
      await guestClient.mutation(api.rooms.join.joinRoom, {
        code: standardCode,
      });
      await t.run(async (ctx) => {
        const cardId = await ctx.db.insert("questionCards", {
          text: "Portrait of a teenager in",
          category: "funny",
          isActive: false,
        });
        await ctx.db.patch(standardRoomId, {
          status: "playing",
          startedAt: Date.now(),
          currentRound: 1,
        });
        await ctx.db.insert("rounds", {
          roomId: standardRoomId,
          roundNumber: 1,
          questionCardId: cardId,
          customPromptText: "Portrait of a teenager in",
          status: "prompt",
          startedAt: Date.now(),
        });
      });

      await expectConvexError(
        guestClient.mutation(api.game.submitPrompt, {
          roomId: standardRoomId,
          prompt: "lingerie",
        }),
        HARD_BLOCK_MESSAGE
      );
    });
  });

  describe("custom deck moderation enforcement, privacy, host transfer, and sentinel card reuse (B3, B4, N1, N3)", () => {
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

    it("throws ConvexError for unsafe custom cards in validateAndSanitizeDeckPrompts", () => {
      expect(() =>
        validateAndSanitizeDeckPrompts(["explicit porn scene"], {})
      ).toThrow(ConvexError);

      expect(() =>
        validateAndSanitizeDeckPrompts(["total bullshit standup"], {
          workSafeStrict: true,
        })
      ).toThrow(ConvexError);
    });

    it("enforces Work-Safe moderation on attach, cross-room edit, strict toggle, and round start (B3)", async () => {
      const t = convexTest(schema);
      const { hostId, guestId } = await createUsers(t);
      const hostClient = asUser(t, hostId);
      const guestClient = asUser(t, guestId);

      await t.mutation(internal.admin.seedQuestionCardsInternal, {});

      const { roomId: casualRoomId } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Casual Room",
          settings: { categories: ["funny"], workSafeStrict: false },
        }
      );

      const { deckId: edgyDeckId } = await hostClient.mutation(
        api.rooms.customDecks.createCustomDeck,
        {
          roomId: casualRoomId,
          title: "Edgy Party Deck",
          occasion: "birthday",
          prompts: ["What a bullshit Monday at brunch"],
          attachToRoom: true,
        }
      );

      const { roomId: workSafeRoomId } = await hostClient.mutation(
        api.rooms.create.createRoom,
        {
          name: "Corporate Offsite",
          settings: { categories: ["work_safe"], workSafeStrict: true },
        }
      );

      await expectConvexError(
        hostClient.mutation(api.rooms.customDecks.attachCustomDeckToRoom, {
          roomId: workSafeRoomId,
          customDeckId: edgyDeckId,
        }),
        WORK_SAFE_BLOCK_MESSAGE
      );

      await expectConvexError(
        hostClient.mutation(api.rooms.settings.updateRoomSettings, {
          roomId: casualRoomId,
          settings: { workSafeStrict: true },
        }),
        "Work-Safe"
      );

      await expectConvexError(
        hostClient.mutation(api.rooms.settings.updateRoomSettings, {
          roomId: casualRoomId,
          settings: { categories: ["work_safe"] },
        }),
        "Work-Safe"
      );

      const { deckId: cleanDeckId } = await hostClient.mutation(
        api.rooms.customDecks.createCustomDeck,
        {
          title: "Reusable Clean Deck",
          occasion: "custom",
          prompts: ["A golden retriever presenting Q4 metrics"],
        }
      );

      await hostClient.mutation(api.rooms.customDecks.attachCustomDeckToRoom, {
        roomId: workSafeRoomId,
        customDeckId: cleanDeckId,
      });

      await expectConvexError(
        hostClient.mutation(api.rooms.customDecks.updateCustomDeck, {
          deckId: cleanDeckId,
          prompts: ["Total bullshit Q4 retro"],
        }),
        WORK_SAFE_BLOCK_MESSAGE
      );

      await t.run(async (ctx) => {
        await ctx.db.patch(cleanDeckId, {
          prompts: ["Total bullshit Q4 retro"],
        });
      });

      const workSafeRoomCode = await t.run(async (ctx) => {
        const r = await ctx.db.get(workSafeRoomId);
        return r!.code;
      });
      await guestClient.mutation(api.rooms.join.joinRoom, {
        code: workSafeRoomCode,
      });
      await t.run(async (ctx) => {
        await ctx.db.patch(workSafeRoomId, {
          status: "starting",
          startedAt: Date.now(),
          currentRound: 1,
        });
      });
      await t.mutation(internal.game.initializeGame, { roomId: workSafeRoomId });

      const round = await t.run(async (ctx) =>
        ctx.db
          .query("rounds")
          .withIndex("by_room", (q) => q.eq("roomId", workSafeRoomId))
          .first()
      );
      expect(round?.customPromptText).toBeUndefined();

      await t.run(async (ctx) => {
        await ctx.db.patch(workSafeRoomId, {
          status: "finished",
          finishedAt: Date.now(),
        });
      });

      await hostClient.mutation(api.rooms.customDecks.updateCustomDeck, {
        deckId: cleanDeckId,
        prompts: ["What a bullshit Monday at brunch"],
      });
    });

    it("enforces room-member privacy, detaches deck on host transfer, reuses sentinel questionCard, and supports delete (B4, N1, N3)", async () => {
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

      const nonMemberDeckView = await otherHostClient.query(
        api.rooms.customDecks.getRoomCustomDeck,
        { roomId }
      );
      expect(nonMemberDeckView).toBeNull();

      const anonDeckView = await t.query(
        api.rooms.customDecks.getRoomCustomDeck,
        { roomId }
      );
      expect(anonDeckView).toBeNull();

      const nonMemberRoomState = await otherHostClient.query(
        api.rooms.state.getRoomState,
        { roomId }
      );
      expect(nonMemberRoomState?.room.customDeck).toBeUndefined();
      expect(nonMemberRoomState?.room.customDeckId).toBeUndefined();

      const anonRoomState = await t.query(api.rooms.state.getRoomState, {
        roomId,
      });
      expect(anonRoomState?.room.customDeck).toBeUndefined();
      expect(anonRoomState?.room.customDeckId).toBeUndefined();

      const memberRoomState = await guestClient.query(
        api.rooms.state.getRoomState,
        { roomId }
      );
      expect(memberRoomState?.room.customDeck?.title).toBe("Maya VIP Deck");

      const { roomId: otherRoomId } = await otherHostClient.mutation(
        api.rooms.create.createRoom,
        { name: "Other Room" }
      );
      await expectConvexError(
        otherHostClient.mutation(
          api.rooms.customDecks.attachCustomDeckToRoom,
          { roomId: otherRoomId, customDeckId: deckId }
        ),
        "You can only attach your own private decks"
      );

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

      const firstTwoTexts = [
        rounds[0].customPromptText,
        rounds[1].customPromptText,
      ];
      expect(new Set(firstTwoTexts)).toEqual(new Set(customPrompts));
      expect(rounds[0].card?._id).toBe(rounds[1].card?._id);
      expect(rounds[0].card?.isActive).toBe(false);
      expect(rounds[0].card?.text).toBe(CUSTOM_CARD_SENTINEL_TEXT);

      const leakedCards = await t.run(async (ctx) => {
        const cards = await ctx.db.query("questionCards").collect();
        return cards.filter((c) => customPrompts.includes(c.text));
      });
      expect(leakedCards).toHaveLength(0);

      expect(rounds[2].customPromptText).toBeUndefined();
      expect(rounds[2].card?.isActive).toBe(true);
      expect(rounds[2].card?.category).toBe("funny");

      await t.run(async (ctx) => {
        await ctx.db.patch(roomId, { currentRound: 1 });
      });

      const hostGameState = await hostClient.query(api.game.getGameState, {
        roomId,
      });
      expect(customPrompts).toContain(hostGameState?.round?.question);

      const guestGameState = await guestClient.query(api.game.getGameState, {
        roomId,
      });
      expect(guestGameState?.round?.question).toBe(
        hostGameState?.round?.question
      );

      const nonMemberGameState = await otherHostClient.query(
        api.game.getGameState,
        { roomId }
      );
      expect(nonMemberGameState?.round?.question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(customPrompts).not.toContain(nonMemberGameState?.round?.question);

      const anonGameState = await t.query(api.game.getGameState, { roomId });
      expect(anonGameState?.round?.question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(customPrompts).not.toContain(anonGameState?.round?.question);

      await t.run(async (ctx) => {
        const roomRounds = await ctx.db
          .query("rounds")
          .withIndex("by_room", (q) => q.eq("roomId", roomId))
          .collect();
        for (const r of roomRounds) {
          await ctx.db.patch(r._id, {
            status: "complete",
            endedAt: Date.now(),
          });
        }
        await ctx.db.patch(roomId, {
          status: "finished",
          currentRound: 3,
          finishedAt: Date.now(),
        });
      });

      const hostSummary = await hostClient.query(api.game.getGameSummary, {
        roomId,
      });
      expect(hostSummary?.roundHighlights).toHaveLength(3);
      expect(
        new Set([
          hostSummary?.roundHighlights[0].question,
          hostSummary?.roundHighlights[1].question,
        ])
      ).toEqual(new Set(customPrompts));
      expect(hostSummary?.roundHighlights[2].question).toBe(
        rounds[2].card?.text
      );

      const guestSummary = await guestClient.query(api.game.getGameSummary, {
        roomId,
      });
      expect(
        new Set([
          guestSummary?.roundHighlights[0].question,
          guestSummary?.roundHighlights[1].question,
        ])
      ).toEqual(new Set(customPrompts));

      const nonMemberSummary = await otherHostClient.query(
        api.game.getGameSummary,
        { roomId }
      );
      expect(nonMemberSummary?.roundHighlights[0].question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(nonMemberSummary?.roundHighlights[1].question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(nonMemberSummary?.roundHighlights[2].question).toBe(
        rounds[2].card?.text
      );

      const anonSummary = await t.query(api.game.getGameSummary, { roomId });
      expect(anonSummary?.roundHighlights[0].question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(anonSummary?.roundHighlights[1].question).toBe(
        PRIVATE_CUSTOM_PROMPT_PLACEHOLDER
      );
      expect(anonSummary?.roundHighlights[2].question).toBe(
        rounds[2].card?.text
      );

      const { roomId: transferRoomId, code: transferCode } =
        await hostClient.mutation(api.rooms.create.createRoom, {
          name: "Host Transfer Room",
        });
      await otherHostClient.mutation(api.rooms.join.joinRoom, {
        code: transferCode,
      });
      await hostClient.mutation(api.rooms.customDecks.attachCustomDeckToRoom, {
        roomId: transferRoomId,
        customDeckId: deckId,
      });

      await hostClient.mutation(api.rooms.players.leaveRoom, {
        roomId: transferRoomId,
      });

      const transferredRoom = await t.run(async (ctx) =>
        ctx.db.get(transferRoomId)
      );
      expect(transferredRoom?.hostId).toBe(otherHostId);
      expect(transferredRoom?.customDeckId).toBeUndefined();

      const newHostDeckView = await otherHostClient.query(
        api.rooms.customDecks.getRoomCustomDeck,
        { roomId: transferRoomId }
      );
      expect(newHostDeckView).toBeNull();

      await expectConvexError(
        otherHostClient.mutation(api.rooms.customDecks.deleteCustomDeck, {
          deckId,
        }),
        "Only the deck owner can delete this deck"
      );

      await hostClient.mutation(api.rooms.customDecks.deleteCustomDeck, {
        deckId,
      });
      const deletedDeck = await t.run(async (ctx) => ctx.db.get(deckId));
      expect(deletedDeck).toBeNull();
    });
  });

  describe("eventInquiries submission & rate sanity (B5 & B7)", () => {
    it("persists valid inquiries across all event kinds and normalizes email", async () => {
      const t = convexTest(schema);

      const guestResult = await t.mutation(api.events.submitEventInquiry, {
        kind: "guest_of_honor",
        name: "  Alex Rivera  ",
        email: "  Alex@Example.COM ",
        companyOrOccasion: "Maya's Austin Bachelorette",
        eventDate: "2026-06-20",
        groupSize: 8,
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
      expect(stored?.groupSize).toBe(8);
    });

    it("rejects invalid fields with ConvexError and enforces per-email rate sanity", async () => {
      const t = convexTest(schema);

      await expectConvexError(
        t.mutation(api.events.submitEventInquiry, {
          kind: "guest_of_honor",
          name: "A",
          email: "valid@example.com",
          companyOrOccasion: "Birthday",
          groupSize: 8,
        }),
        "Please enter your name"
      );

      await expectConvexError(
        t.mutation(api.events.submitEventInquiry, {
          kind: "corporate_event",
          name: "Jordan Kim",
          email: "not-an-email",
          companyOrOccasion: "Acme",
          groupSize: 20,
        }),
        "Please enter a valid email address."
      );

      await expectConvexError(
        t.mutation(api.events.submitEventInquiry, {
          kind: "team_subscription",
          name: "Jordan Kim",
          email: "jordan@acme.com",
          companyOrOccasion: "Acme",
          groupSize: 1,
        }),
        "Group size must be a whole number between 2 and 500."
      );

      await expectConvexError(
        t.mutation(api.events.submitEventInquiry, {
          kind: "team_subscription",
          name: "Jordan Kim",
          email: "jordan@acme.com",
          companyOrOccasion: "Acme",
          groupSize: 501,
        }),
        "Group size must be a whole number between 2 and 500."
      );

      for (let i = 0; i < 5; i++) {
        await t.mutation(api.events.submitEventInquiry, {
          kind: "venue_partner",
          name: "Spam Tester",
          email: "repeat@example.com",
          companyOrOccasion: `Event ${i + 1}`,
          groupSize: 20,
        });
      }

      await expectConvexError(
        t.mutation(api.events.submitEventInquiry, {
          kind: "venue_partner",
          name: "Spam Tester",
          email: "repeat@example.com",
          companyOrOccasion: "Event 6",
          groupSize: 20,
        }),
        "You have submitted several requests recently."
      );
    });
  });
});
