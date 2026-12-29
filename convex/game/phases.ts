import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { GAME_CONFIG } from "../lib/constants";
import { recordEvent } from "../lib/events";
import { gameLog } from "../lib/logger";

const log = gameLog.phases;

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

export const transitionPhase = internalMutation({
  args: {
    roundId: v.id("rounds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    log.info("transition_started", { roundId: args.roundId });

    const round = await ctx.db.get(args.roundId);
    if (!round) {
      log.warn("round_not_found", { roundId: args.roundId });
      return null;
    }

    log.debug("current_status", { roundId: args.roundId, status: round.status });

    const MINIMUM_PHASE_DURATION_MS = 1000; // 1 second minimum
    if (round.phaseEndTime && round.status !== "generating" && round.status !== "complete") {
      let promptDurationMs: number | undefined;
      if (round.status === "prompt") {
        const roomForTiming = await ctx.db.get(round.roomId);
        promptDurationMs = getPromptPhaseDurationMs(roomForTiming?.settings.timePerRound);
      }
      const phaseDuration = getPhaseDuration(round.status, promptDurationMs);
      const phaseStartTime = round.phaseEndTime - phaseDuration;
      const timeInPhase = Date.now() - phaseStartTime;

      if (timeInPhase < MINIMUM_PHASE_DURATION_MS) {
        log.warn("duplicate_transition_ignored", {
          roundId: args.roundId,
          status: round.status,
          timeInPhaseMs: timeInPhase,
        });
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

        await ctx.db.patch(args.roundId, {
          status: "generating",
          phaseEndTime: Date.now() + GAME_CONFIG.GENERATION_PHASE_DURATION,
          generationStartedAt: Date.now(),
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
          Date.now() + GAME_CONFIG.GENERATION_PHASE_DURATION,
          internal.game.transitionPhase,
          { roundId: args.roundId }
        );

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: generatingScheduledJobId,
        });
        break;
      }

      case "generating": {
        await ctx.db.patch(args.roundId, {
          status: "voting",
          phaseEndTime: Date.now() + GAME_CONFIG.VOTING_PHASE_DURATION,
        });

        log.info("transitioning_to_voting", { roundId: args.roundId });

        const votingScheduledJobId = await ctx.scheduler.runAt(
          Date.now() + GAME_CONFIG.VOTING_PHASE_DURATION,
          internal.game.transitionPhase,
          { roundId: args.roundId }
        );

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: votingScheduledJobId,
        });
        break;
      }

      case "voting": {
        await ctx.db.patch(args.roundId, {
          status: "results",
          phaseEndTime: Date.now() + GAME_CONFIG.RESULTS_PHASE_DURATION,
        });

        log.info("transitioning_to_results", { roundId: args.roundId });

        await ctx.scheduler.runAfter(0, internal.game.calculateScores, {
          roundId: args.roundId,
        });

        const resultsScheduledJobId = await ctx.scheduler.runAt(
          Date.now() + GAME_CONFIG.RESULTS_PHASE_DURATION,
          internal.game.transitionPhase,
          { roundId: args.roundId }
        );

        await ctx.db.patch(args.roundId, {
          scheduledTransitionId: resultsScheduledJobId,
        });
        break;
      }

      case "results": {
        await ctx.db.patch(args.roundId, {
          status: "complete",
          endedAt: Date.now(),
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
