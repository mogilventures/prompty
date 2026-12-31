import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { GAME_CONFIG } from "../lib/constants";
import { recordEvent } from "../lib/events";
import type { Doc, Id } from "../_generated/dataModel";
import {
  ALL_IMAGES_FAILED_MESSAGE,
  isValidVotableImage,
  NO_PROMPTS_MESSAGE,
} from "../lib/gameLogic";
import { gameLog } from "../lib/logger";
import { cannedIntro } from "../lib/roast";

const log = gameLog.phases;

export const MINIMUM_PHASE_DURATION_MS = 1000;
export const EARLY_TRANSITION_MIN_DELAY_MS = 500;

export function getPromptPhaseDurationMs(timePerRound?: number): number {
  return Math.min(300, Math.max(30, timePerRound || 60)) * 1000;
}

export function getPhaseDuration(status: string, promptDurationMs?: number): number {
  switch (status) {
    case "prompt":
      return promptDurationMs ?? GAME_CONFIG.PROMPT_PHASE_DURATION;
    case "generating":
      return GAME_CONFIG.GENERATION_PHASE_DURATION;
    case "voting":
      return GAME_CONFIG.VOTING_PHASE_DURATION;
    case "results":
      return GAME_CONFIG.RESULTS_PHASE_DURATION;
    default:
      return 0;
  }
}

export function computeMinimumPhaseRemainingMs(
  status: string,
  phaseEndTime: number | undefined,
  now: number,
  promptDurationMs?: number
): number {
  if (!phaseEndTime || status === "generating" || status === "complete") {
    return 0;
  }
  const phaseDuration = getPhaseDuration(status, promptDurationMs);
  const phaseStartTime = phaseEndTime - phaseDuration;
  const elapsedMs = now - phaseStartTime;
  return elapsedMs < MINIMUM_PHASE_DURATION_MS
    ? MINIMUM_PHASE_DURATION_MS - elapsedMs
    : 0;
}

export function computeEarlyTransitionDelayMs(
  status: string,
  phaseEndTime: number | undefined,
  now: number,
  promptDurationMs?: number
): number {
  const remainingMinMs = computeMinimumPhaseRemainingMs(
    status,
    phaseEndTime,
    now,
    promptDurationMs
  );
  return Math.max(EARLY_TRANSITION_MIN_DELAY_MS, remainingMinMs);
}

async function getVotability(
  ctx: MutationCtx,
  roundId: Id<"rounds">
): Promise<{ hasPrompts: boolean; hasVotableImage: boolean }> {
  const prompts = await ctx.db
    .query("prompts")
    .withIndex("by_round", (q) => q.eq("roundId", roundId))
    .collect();
  const images = await Promise.all(
    prompts.map((prompt) =>
      ctx.db
        .query("generatedImages")
        .withIndex("by_prompt", (q) => q.eq("promptId", prompt._id))
        .collect()
    )
  );
  return {
    hasPrompts: prompts.length > 0,
    hasVotableImage: images.flat().some(isValidVotableImage),
  };
}

async function enterResults(
  ctx: MutationCtx,
  round: Doc<"rounds">,
  now: number,
  generationError?: string
): Promise<void> {
  const phaseEndTime = now + GAME_CONFIG.RESULTS_PHASE_DURATION;
  const scheduledTransitionId = await ctx.scheduler.runAt(
    phaseEndTime,
    internal.game.transitionPhase,
    { roundId: round._id, expectedStatus: "results" }
  );
  await ctx.db.patch(round._id, {
    status: "results",
    phaseEndTime,
    scheduledTransitionId,
    ...(generationError !== undefined ? { generationError } : {}),
  });
  log.info("transitioning_to_results", { roundId: round._id });
}

export const transitionPhase = internalMutation({
  args: {
    roundId: v.id("rounds"),
    expectedStatus: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.info("transition_started", { roundId: args.roundId });

    const round = await ctx.db.get(args.roundId);
    if (!round) {
      log.warn("round_not_found", { roundId: args.roundId });
      return null;
    }

    if (args.expectedStatus && round.status !== args.expectedStatus) {
      log.debug("stale_transition_ignored", {
        roundId: args.roundId,
        expectedStatus: args.expectedStatus,
        actualStatus: round.status,
      });
      return null;
    }

    log.debug("current_status", { roundId: args.roundId, status: round.status });

    const now = Date.now();
    if (round.phaseEndTime && round.status !== "generating" && round.status !== "complete") {
      let promptDurationMs: number | undefined;
      if (round.status === "prompt") {
        const roomForTiming = await ctx.db.get(round.roomId);
        promptDurationMs = getPromptPhaseDurationMs(roomForTiming?.settings.timePerRound);
      }
      const remainingMinMs = computeMinimumPhaseRemainingMs(
        round.status,
        round.phaseEndTime,
        now,
        promptDurationMs
      );

      if (remainingMinMs > 0) {
        if (!round.scheduledTransitionId) {
          const rescheduledJobId = await ctx.scheduler.runAfter(
            remainingMinMs,
            internal.game.transitionPhase,
            {
              roundId: args.roundId,
              expectedStatus: round.status,
            }
          );
          await ctx.db.patch(args.roundId, {
            scheduledTransitionId: rescheduledJobId,
          });
          log.info("early_transition_rescheduled", {
            roundId: args.roundId,
            status: round.status,
            delayMs: remainingMinMs,
          });
        } else {
          log.warn("duplicate_transition_ignored", {
            roundId: args.roundId,
            status: round.status,
            remainingMinMs,
          });
        }
        return null;
      }
    }

    if (round.scheduledTransitionId) {
      await ctx.db.patch(args.roundId, {
        scheduledTransitionId: undefined,
      });
      log.debug("cleared_scheduled_transition", { roundId: args.roundId });
    }

    switch (round.status) {
      case "prompt": {
        const prompts = await ctx.db
          .query("prompts")
          .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
          .collect();

        const phaseEndTime = now + GAME_CONFIG.GENERATION_PHASE_DURATION;
        await ctx.db.patch(args.roundId, {
          status: "generating",
          phaseEndTime,
          generationStartedAt: now,
          generationExpectedCount: prompts.length,
          generationCompletedCount: 0,
        });

        log.info("transitioning_to_generating", {
          roundId: args.roundId,
          promptCount: prompts.length,
        });

        await ctx.scheduler.runAfter(1000, internal.game.verifyAndTriggerGeneration, {
          roundId: args.roundId,
          retryCount: 0,
        });

        const generatingScheduledJobId = await ctx.scheduler.runAt(
          phaseEndTime,
          internal.game.transitionPhase,
          { roundId: args.roundId, expectedStatus: "generating" }
        );

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: generatingScheduledJobId,
        });
        break;
      }

      case "generating": {
        const { hasPrompts, hasVotableImage } = await getVotability(ctx, round._id);
        if (!hasVotableImage) {
          log.warn("voting_skipped_no_votable_images", { roundId: args.roundId });
          await enterResults(
            ctx,
            round,
            now,
            round.generationError ??
              (hasPrompts ? ALL_IMAGES_FAILED_MESSAGE : NO_PROMPTS_MESSAGE)
          );
          break;
        }

        const phaseEndTime = now + GAME_CONFIG.VOTING_PHASE_DURATION;
        await ctx.db.patch(args.roundId, {
          status: "voting",
          phaseEndTime,
        });

        log.info("transitioning_to_voting", { roundId: args.roundId });

        await ctx.scheduler.runAfter(0, internal.game.castGremlinVotes, {
          roundId: args.roundId,
        });

        const votingScheduledJobId = await ctx.scheduler.runAt(
          phaseEndTime,
          internal.game.transitionPhase,
          { roundId: args.roundId, expectedStatus: "voting" }
        );

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: votingScheduledJobId,
        });
        break;
      }

      case "voting": {
        const room = await ctx.db.get(round.roomId);
        const voiceHostEnabled = room !== null && room.settings.enableVoiceHost !== false;
        if (voiceHostEnabled) {
          const anyVote = await ctx.db
            .query("votes")
            .withIndex("by_round", (q) => q.eq("roundId", args.roundId))
            .first();
          await ctx.db.patch(args.roundId, {
            roastLines: [cannedIntro(anyVote !== null)],
            roastAudioStorageId: undefined,
            roastAudioStatus: "pending",
          });
        }

        await enterResults(ctx, round, now);

        await ctx.scheduler.runAfter(0, internal.game.calculateScores, {
          roundId: args.roundId,
        });

        if (voiceHostEnabled) {
          await ctx.scheduler.runAfter(0, internal.generate.roast.generateRoast, {
            roundId: args.roundId,
          });
        }
        break;
      }

      case "results": {
        await ctx.db.patch(args.roundId, {
          status: "complete",
          endedAt: now,
        });

        log.info("round_complete", { roundId: args.roundId });

        const room = await ctx.db.get(round.roomId);
        await recordEvent(ctx, {
          name: "round_completed",
          userId: room?.hostId,
          roomId: round.roomId,
          gameId: round.gameId,
          props: { roundNumber: round.roundNumber },
        });

        if (room && room.currentRound && room.currentRound < room.settings.roundsPerGame) {
          await ctx.scheduler.runAfter(2000, internal.game.startNextRound, {
            roomId: round.roomId,
          });
        } else {
          await ctx.scheduler.runAfter(0, internal.game.endGame, {
            roomId: round.roomId,
          });
        }
        break;
      }
    }

    return null;
  },
});
