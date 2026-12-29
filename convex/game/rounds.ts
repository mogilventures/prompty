import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { filterCardsByCategories } from "../lib/promptPacks";
import { gameLog } from "../lib/logger";
import { getPromptPhaseDurationMs } from "./phases";

const log = gameLog.rounds;

export interface SelectedRoundCard {
  readonly questionCardId: Id<"questionCards">;
  readonly customPromptText?: string;
}

export async function selectQuestionCardForRound(
  ctx: MutationCtx,
  room: Doc<"rooms">,
  previousRounds: ReadonlyArray<Doc<"rounds">>
): Promise<SelectedRoundCard> {
  if (room.customDeckId) {
    const customDeck = await ctx.db.get(room.customDeckId);
    if (customDeck && customDeck.prompts.length > 0) {
      const currentMatchRounds =
        room.startedAt !== undefined
          ? previousRounds.filter((r) => r.startedAt >= room.startedAt!)
          : previousRounds;

      const usedCustomPrompts = new Set<string>();
      for (const round of currentMatchRounds) {
        if (round.customPromptText) {
          usedCustomPrompts.add(round.customPromptText);
        }
      }

      const unusedCustomPrompts = customDeck.prompts.filter(
        (promptText) => !usedCustomPrompts.has(promptText)
      );

      if (unusedCustomPrompts.length > 0) {
        const chosenText =
          unusedCustomPrompts[
            Math.floor(Math.random() * unusedCustomPrompts.length)
          ];
        const questionCardId = await ctx.db.insert("questionCards", {
          text: chosenText,
          category: "custom",
          isActive: false,
        });
        return {
          questionCardId,
          customPromptText: chosenText,
        };
      }
    }
  }

  const usedCardIds = new Set(previousRounds.map((r) => r.questionCardId));

  const allActiveCards = await ctx.db
    .query("questionCards")
    .withIndex("by_active", (q) => q.eq("isActive", true))
    .collect();

  const packCards = filterCardsByCategories(
    allActiveCards,
    room.settings.categories
  );
  const unusedPackCards = packCards.filter(
    (card) => !usedCardIds.has(card._id)
  );

  let questionCard =
    unusedPackCards.length > 0
      ? unusedPackCards[Math.floor(Math.random() * unusedPackCards.length)]
      : packCards.length > 0
        ? packCards[Math.floor(Math.random() * packCards.length)]
        : undefined;

  if (!questionCard) {
    log.warn("no_question_cards_available", { roomId: room._id });
    await ctx.runMutation(internal.game.ensureQuestionCards, {});

    const fallbackCards = await ctx.db
      .query("questionCards")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .collect();

    if (fallbackCards.length === 0) {
      throw new Error("Failed to seed question cards for next round");
    }

    const eligibleFallbackCards = filterCardsByCategories(
      fallbackCards,
      room.settings.categories
    );
    questionCard =
      eligibleFallbackCards[
        Math.floor(Math.random() * eligibleFallbackCards.length)
      ];
  }

  return { questionCardId: questionCard._id };
}

export const startNextRound = internalMutation({
  args: {
    roomId: v.id("rooms"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room || !room.currentRound) return null;

    const nextRoundNumber = room.currentRound + 1;

    const previousRounds = await ctx.db
      .query("rounds")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .collect();

    const selectedCard = await selectQuestionCardForRound(
      ctx,
      room,
      previousRounds
    );

    const now = Date.now();
    const promptDurationMs = getPromptPhaseDurationMs(room.settings.timePerRound);
    const phaseEndTime = now + promptDurationMs;
    const roundId = await ctx.db.insert("rounds", {
      roomId: args.roomId,
      gameId: room.currentGameId,
      roundNumber: nextRoundNumber,
      questionCardId: selectedCard.questionCardId,
      ...(selectedCard.customPromptText !== undefined
        ? { customPromptText: selectedCard.customPromptText }
        : {}),
      status: "prompt",
      startedAt: now,
      phaseEndTime,
    });

    await ctx.db.patch(args.roomId, {
      currentRound: nextRoundNumber,
    });

    const scheduledJobId = await ctx.scheduler.runAt(
      phaseEndTime,
      internal.game.transitionPhase,
      { roundId, expectedStatus: "prompt" }
    );

    await ctx.db.patch(roundId, {
      scheduledTransitionId: scheduledJobId,
    });

    log.info("next_round_started", {
      roomId: args.roomId,
      roundNumber: nextRoundNumber,
      roundId,
    });

    return null;
  },
});
