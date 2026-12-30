import { internalMutation, internalQuery } from "../_generated/server";
import { v } from "convex/values";
import {
  countValidVotesPerImage,
  findWinningImages,
  getPlayerDisplayName,
} from "../lib/gameLogic";
import { roastLineValidator } from "../lib/roast";

export const getRoastContext = internalQuery({
  args: { roundId: v.id("rounds") },
  returns: v.union(
    v.null(),
    v.object({
      question: v.string(),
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

    return { question: round.customPromptText ?? card?.text ?? "", winners };
  },
});

export const storeRoastLines = internalMutation({
  args: {
    roundId: v.id("rounds"),
    roastLines: v.array(roastLineValidator),
    roastAudioStorageId: v.optional(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const round = await ctx.db.get(args.roundId);
    if (round) {
      await ctx.db.patch(args.roundId, {
        roastLines: args.roastLines,
        roastAudioStorageId: args.roastAudioStorageId,
      });
    }
    return null;
  },
});
