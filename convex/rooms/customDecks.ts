import { mutation, query } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  CUSTOM_DECK_LIMITS,
  validateAndSanitizeDeckPrompts,
} from "../lib/customDeck";
import { assertModeratedPrompt, isRoomWorkSafe } from "../lib/moderation";

const occasionValidator = v.union(
  v.literal("bachelorette"),
  v.literal("wedding"),
  v.literal("birthday"),
  v.literal("corporate"),
  v.literal("custom")
);

export const createCustomDeck = mutation({
  args: {
    roomId: v.optional(v.id("rooms")),
    title: v.string(),
    occasion: occasionValidator,
    honoreeName: v.optional(v.string()),
    prompts: v.array(v.string()),
    attachToRoom: v.optional(v.boolean()),
  },
  returns: v.object({
    deckId: v.id("customDecks"),
    promptCount: v.float64(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("User not found");
    if (user.isAnonymous) {
      throw new ConvexError("Please sign in with email to create a custom deck.");
    }

    const title = args.title.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
    if (title.length < CUSTOM_DECK_LIMITS.MIN_TITLE_LENGTH) {
      throw new ConvexError("Deck title must be at least 2 characters");
    }
    if (title.length > CUSTOM_DECK_LIMITS.MAX_TITLE_LENGTH) {
      throw new ConvexError("Deck title must be 80 characters or less");
    }

    let room = null;
    if (args.roomId) {
      room = await ctx.db.get(args.roomId);
      if (!room) throw new ConvexError("Room not found");
      if (room.hostId !== user._id) {
        throw new ConvexError("Only the host can attach a custom deck");
      }
      if (room.status !== "waiting") {
        throw new ConvexError("Cannot change custom deck after game starts");
      }
    }

    const workSafeStrict =
      args.occasion === "corporate" || isRoomWorkSafe(room?.settings);

    assertModeratedPrompt(title, { workSafeStrict });

    const honoreeName = args.honoreeName
      ? args.honoreeName.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 64)
      : undefined;

    if (honoreeName) {
      assertModeratedPrompt(honoreeName, { workSafeStrict });
    }

    const sanitizedPrompts = validateAndSanitizeDeckPrompts(args.prompts, {
      workSafeStrict,
    });

    const deckId = await ctx.db.insert("customDecks", {
      ownerUserId: user._id,
      ...(args.roomId ? { roomId: args.roomId } : {}),
      title,
      occasion: args.occasion,
      ...(honoreeName ? { honoreeName } : {}),
      prompts: sanitizedPrompts,
      createdAt: Date.now(),
    });

    if (room && args.attachToRoom !== false) {
      await ctx.db.patch(room._id, {
        customDeckId: deckId,
        ...(args.occasion === "corporate"
          ? {
              settings: {
                ...room.settings,
                workSafeStrict: true,
              },
            }
          : {}),
      });
    }

    return {
      deckId,
      promptCount: sanitizedPrompts.length,
    };
  },
});

export const updateCustomDeck = mutation({
  args: {
    deckId: v.id("customDecks"),
    title: v.optional(v.string()),
    occasion: v.optional(occasionValidator),
    honoreeName: v.optional(v.string()),
    prompts: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const deck = await ctx.db.get(args.deckId);
    if (!deck) throw new ConvexError("Custom deck not found");
    if (deck.ownerUserId !== userId) {
      throw new ConvexError("Only the deck owner can update this deck");
    }

    const occasion = args.occasion ?? deck.occasion;
    const attachedRooms = await ctx.db
      .query("rooms")
      .withIndex("by_custom_deck", (q) => q.eq("customDeckId", args.deckId))
      .collect();

    const anyAttachedRoomWorkSafe = attachedRooms.some(
      (room) => room.status !== "finished" && isRoomWorkSafe(room.settings)
    );
    const workSafeStrict = occasion === "corporate" || anyAttachedRoomWorkSafe;

    const patch: {
      title?: string;
      occasion?: typeof occasion;
      honoreeName?: string;
      prompts?: Array<string>;
    } = {};

    const nextTitle =
      args.title !== undefined
        ? args.title.replace(/[<>]/g, "").replace(/\s+/g, " ").trim()
        : deck.title;
    if (nextTitle.length < CUSTOM_DECK_LIMITS.MIN_TITLE_LENGTH) {
      throw new ConvexError("Deck title must be at least 2 characters");
    }
    if (nextTitle.length > CUSTOM_DECK_LIMITS.MAX_TITLE_LENGTH) {
      throw new ConvexError("Deck title must be 80 characters or less");
    }
    assertModeratedPrompt(nextTitle, { workSafeStrict });
    if (args.title !== undefined) {
      patch.title = nextTitle;
    }

    if (args.occasion !== undefined) {
      patch.occasion = args.occasion;
    }

    const nextHonoree =
      args.honoreeName !== undefined
        ? args.honoreeName
            .replace(/[<>]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 64)
        : deck.honoreeName;
    if (nextHonoree) {
      assertModeratedPrompt(nextHonoree, { workSafeStrict });
    }
    if (args.honoreeName !== undefined) {
      patch.honoreeName = nextHonoree;
    }

    const validatedPrompts = validateAndSanitizeDeckPrompts(
      args.prompts ?? deck.prompts,
      { workSafeStrict }
    );
    if (args.prompts !== undefined) {
      patch.prompts = validatedPrompts;
    }

    await ctx.db.patch(args.deckId, patch);
    return null;
  },
});

export const deleteCustomDeck = mutation({
  args: {
    deckId: v.id("customDecks"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const deck = await ctx.db.get(args.deckId);
    if (!deck) throw new ConvexError("Custom deck not found");
    if (deck.ownerUserId !== userId) {
      throw new ConvexError("Only the deck owner can delete this deck");
    }

    const attachedRooms = await ctx.db
      .query("rooms")
      .withIndex("by_custom_deck", (q) => q.eq("customDeckId", args.deckId))
      .collect();

    for (const room of attachedRooms) {
      await ctx.db.patch(room._id, { customDeckId: undefined });
    }

    await ctx.db.delete(args.deckId);
    return null;
  },
});

export const attachCustomDeckToRoom = mutation({
  args: {
    roomId: v.id("rooms"),
    customDeckId: v.union(v.id("customDecks"), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room not found");
    if (room.hostId !== userId) {
      throw new ConvexError("Only the host can attach a custom deck");
    }
    if (room.status !== "waiting") {
      throw new ConvexError("Cannot change custom deck after game starts");
    }

    if (args.customDeckId === null) {
      await ctx.db.patch(args.roomId, { customDeckId: undefined });
      return null;
    }

    const deck = await ctx.db.get(args.customDeckId);
    if (!deck) throw new ConvexError("Custom deck not found");
    if (deck.ownerUserId !== userId) {
      throw new ConvexError("You can only attach your own private decks");
    }

    const workSafeStrict =
      deck.occasion === "corporate" || isRoomWorkSafe(room.settings);

    assertModeratedPrompt(deck.title, { workSafeStrict });
    if (deck.honoreeName) {
      assertModeratedPrompt(deck.honoreeName, { workSafeStrict });
    }
    for (const card of deck.prompts) {
      assertModeratedPrompt(card, { workSafeStrict });
    }

    await ctx.db.patch(args.roomId, {
      customDeckId: deck._id,
      ...(deck.occasion === "corporate"
        ? {
            settings: {
              ...room.settings,
              workSafeStrict: true,
            },
          }
        : {}),
    });

    return null;
  },
});

export const listMyCustomDecks = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("customDecks"),
      title: v.string(),
      occasion: occasionValidator,
      honoreeName: v.optional(v.string()),
      prompts: v.array(v.string()),
      createdAt: v.float64(),
    })
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const decks = await ctx.db
      .query("customDecks")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", userId))
      .order("desc")
      .take(25);

    return decks.map((deck) => ({
      _id: deck._id,
      title: deck.title,
      occasion: deck.occasion,
      ...(deck.honoreeName !== undefined ? { honoreeName: deck.honoreeName } : {}),
      prompts: deck.prompts,
      createdAt: deck.createdAt,
    }));
  },
});

export const getRoomCustomDeck = query({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("customDecks"),
      title: v.string(),
      occasion: occasionValidator,
      honoreeName: v.optional(v.string()),
      promptCount: v.float64(),
      prompts: v.optional(v.array(v.string())),
    })
  ),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    const membership = await ctx.db
      .query("players")
      .withIndex("by_room_and_user", (q) =>
        q.eq("roomId", args.roomId).eq("userId", userId)
      )
      .unique();
    if (!membership || membership.status === "kicked") return null;

    const room = await ctx.db.get(args.roomId);
    if (!room || !room.customDeckId) return null;

    const deck = await ctx.db.get(room.customDeckId);
    if (!deck) return null;

    const isOwner = userId === deck.ownerUserId;

    return {
      _id: deck._id,
      title: deck.title,
      occasion: deck.occasion,
      ...(deck.honoreeName !== undefined ? { honoreeName: deck.honoreeName } : {}),
      promptCount: deck.prompts.length,
      ...(isOwner ? { prompts: deck.prompts } : {}),
    };
  },
});
