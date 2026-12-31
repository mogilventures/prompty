import { internalMutation, internalQuery } from "../_generated/server";
import { v } from "convex/values";
import {
  countValidVotesPerImage,
  findWinningImages,
  getPlayerDisplayName,
} from "../lib/gameLogic";
import { roastAudioStatusValidator, roastLineValidator } from "../lib/roast";

export const getRoastContext = internalQuery({
  args: { roundId: v.id("rounds") },
  returns: v.union(
    v.null(),
    v.object({
      question: v.string(),
      intro: v.optional(roastLineValidator),
      winners: v.array(
        v.object({
          imageId: v.id("generatedImages"),
          name: v.string(),
          promptText: v.string(),
        })
      ),
    })
  ),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (!round) return null;

    const card = await ctx.db.get(round.questionCardId);
    const votes = await ctx.db
      .query("votes")
      .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
      .collect();

    const winners = await Promise.all(
      findWinningImages(await countValidVotesPerImage(ctx, votes)).map(async (imageId) => {
        const image = await ctx.db.get(imageId);
        const prompt = image ? await ctx.db.get(image.promptId) : null;
        const player = prompt ? await ctx.db.get(prompt.playerId) : null;
        const user = player ? await ctx.db.get(player.userId) : null;
        return {
          imageId,
          name: getPlayerDisplayName(user),
          promptText: prompt?.text ?? "",
        };
      })
    );

    const intro = round.roastLines?.find((entry) => entry.kind === "intro");
    return {
      question: round.customPromptText ?? card?.text ?? "",
      ...(intro ? { intro } : {}),
      winners,
    };
  },
});

export const storeRoastLines = internalMutation({
  args: {
    roundId: v.id("rounds"),
    roastLines: v.array(roastLineValidator),
    roastAudioStatus: roastAudioStatusValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (round) {
      await ctx.db.patch(args.roundId, {
        roastLines: args.roastLines,
        roastAudioStorageId: undefined,
        roastAudioStatus: args.roastAudioStatus,
      });
    }
    return null;
  },
});

export const storeRoastAudio = internalMutation({
  args: {
    roundId: v.id("rounds"),
    roastAudioStorageId: v.optional(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (round) {
      await ctx.db.patch(args.roundId, {
        roastAudioStorageId: args.roastAudioStorageId,
        roastAudioStatus: args.roastAudioStorageId ? "ready" : "failed",
      });
    }
    return null;
  },
});
