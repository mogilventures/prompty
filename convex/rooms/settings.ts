import { mutation } from "../_generated/server";
import { ConvexError, v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { SOLO_MAX_ROUNDS } from "../lib/gremlins";
import { assertValidPromptPackCategories } from "../lib/promptPacks";
import { isRoomWorkSafe, moderatePromptText } from "../lib/moderation";
import { assertValidRoomLimits } from "./helpers";

export const updateRoomSettings = mutation({
  args: {
    roomId: v.id("rooms"),
    settings: v.object({
      maxPlayers: v.optional(v.float64()),
      roundsPerGame: v.optional(v.float64()),
      timePerRound: v.optional(v.float64()),
      isPrivate: v.optional(v.boolean()),
      categories: v.optional(v.array(v.string())),
      enableVoiceHost: v.optional(v.boolean()),
      workSafeStrict: v.optional(v.boolean()),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not authenticated");

    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room not found");

    if (room.status !== "waiting") {
      throw new ConvexError("Cannot change settings after game starts");
    }

    const user = await ctx.db.get(userId);
    if (!user || user._id !== room.hostId) {
      throw new ConvexError("Only the host can update settings");
    }

    assertValidRoomLimits(args.settings);
    const newSettings = { ...room.settings };

    if (args.settings.maxPlayers !== undefined) {
      newSettings.maxPlayers = args.settings.maxPlayers;
    }

    if (args.settings.roundsPerGame !== undefined) {
      if (room.isSolo && user.isAnonymous === true && args.settings.roundsPerGame > SOLO_MAX_ROUNDS) {
        throw new ConvexError(`Anonymous solo games are capped at ${SOLO_MAX_ROUNDS} rounds`);
      }
      newSettings.roundsPerGame = args.settings.roundsPerGame;
    }

    if (args.settings.timePerRound !== undefined) {
      newSettings.timePerRound = args.settings.timePerRound;
    }

    if (args.settings.isPrivate !== undefined) {
      newSettings.isPrivate = args.settings.isPrivate;
    }

    if (args.settings.categories !== undefined) {
      newSettings.categories = assertValidPromptPackCategories(args.settings.categories);
    }

    if (args.settings.enableVoiceHost !== undefined) {
      newSettings.enableVoiceHost = args.settings.enableVoiceHost;
    }

    if (args.settings.workSafeStrict !== undefined) {
      newSettings.workSafeStrict = args.settings.workSafeStrict;
    }

    if (room.customDeckId && isRoomWorkSafe(newSettings)) {
      const deck = await ctx.db.get(room.customDeckId);
      if (deck) {
        const textsToCheck = [
          deck.title,
          ...(deck.honoreeName ? [deck.honoreeName] : []),
          ...deck.prompts,
        ];
        const hasUnsafeCard = textsToCheck.some(
          (text) => !moderatePromptText(text, { workSafeStrict: true }).allowed
        );
        if (hasUnsafeCard) {
          throw new ConvexError(
            "Your attached custom deck has cards that aren't Work-Safe. Edit or detach the deck before enabling Work-Safe mode."
          );
        }
      }
    }

    await ctx.db.patch(args.roomId, { settings: newSettings });

    return null;
  },
});
