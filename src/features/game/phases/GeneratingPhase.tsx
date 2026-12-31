import React, { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { GenerationErrorBanner } from "@/components/game/GenerationErrorBanner";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import type { BasePhaseProps } from "@/features/game/types";
import { playGameSfx } from "@/lib/gameSfx";
import { cn } from "@/lib/utils";

const SILHOUETTES = [
  { sky: "bg-primary/50", body: "left-[20%] top-[30%] h-[55%] w-[40%] bg-highlight", accent: "right-[15%] top-[15%] h-[30%] w-[30%] bg-success" },
  { sky: "bg-highlight/60", body: "left-[30%] top-[20%] h-[65%] w-[45%] bg-primary", accent: "bottom-[10%] left-[10%] h-[25%] w-[35%] bg-foreground" },
  { sky: "bg-success/50", body: "left-[15%] top-[40%] h-[45%] w-[60%] bg-warning", accent: "right-[20%] top-[10%] h-[35%] w-[25%] bg-primary" },
  { sky: "bg-warning/50", body: "left-[35%] top-[25%] h-[60%] w-[35%] bg-foreground", accent: "left-[10%] top-[15%] h-[30%] w-[30%] bg-primary" },
];

function PaintingSlot({ index, isReady }: { index: number; isReady: boolean }) {
  const reduceMotion = useReducedMotion() ?? false;
  const silhouette = SILHOUETTES[index % SILHOUETTES.length];

  return (
    <li
      className={cn(
        "relative w-[calc((100%-1.5rem)/3)] sm:w-[calc((100%-2.25rem)/4)] aspect-square overflow-hidden rounded-xl border bg-muted transition-colors duration-150",
        isReady ? "border-success" : "border-dashed border-border"
      )}
      aria-label={`Painting ${index + 1}: ${isReady ? "ready" : "in progress"}`}
      data-testid={`generation-slot-${index + 1}`}
      data-arrived={isReady}
    >
      {isReady ? (
        <motion.div
          initial={{ opacity: 0, transform: reduceMotion ? "scale(1)" : "scale(0.94)" }}
          animate={{ opacity: 1, transform: "scale(1)" }}
          transition={{ type: "spring", duration: 0.35, bounce: reduceMotion ? 0 : 0.2 }}
          className="absolute inset-0"
          aria-hidden="true"
        >
          <div className={cn("absolute -inset-[20%] blur-[20px]", silhouette.sky)}>
            <span className={cn("absolute rounded-full", silhouette.body)} />
            <span className={cn("absolute rounded-full", silhouette.accent)} />
          </div>
          <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-success text-success-foreground">
            <Check className="h-4 w-4" />
          </span>
        </motion.div>
      ) : (
        <span
          className="absolute inset-0 flex items-center justify-center font-display text-2xl tabular-nums text-muted-foreground"
          aria-hidden="true"
        >
          {index + 1}
        </span>
      )}
    </li>
  );
}

const GeneratingPhase: React.FC<BasePhaseProps> = ({ gameState }) => {
  const { players, round, myPrompt } = gameState;
  const expectedCount = Math.max(1, round?.generationExpectedCount ?? players.length);
  const completedCount = Math.min(expectedCount, round?.generationCompletedCount ?? 0);
  const isComplete = completedCount >= expectedCount;
  const previousCount = useRef(completedCount);

  useEffect(() => {
    if (completedCount > previousCount.current) playGameSfx("tick");
    previousCount.current = completedCount;
  }, [completedCount]);

  return (
    <div className="space-y-6" data-testid="generating-phase">
      <GenerationErrorBanner message={round?.generationError} />

      <div className="space-y-3 text-center">
        <PhaseHeading>Generating AI masterpieces</PhaseHeading>
        {round && (
          <p className="mx-auto max-w-2xl text-xl" data-testid="generating-own-prompt">
            {myPrompt ? (
              <JoinedSentence question={round.question} punchline={myPrompt} />
            ) : (
              <span className="text-muted-foreground">{round.question}</span>
            )}
          </p>
        )}
      </div>

      <div className="mx-auto max-w-2xl space-y-2">
        <p
          className="text-center font-display text-lg tabular-nums"
          data-testid="generation-counter"
        >
          {isComplete
            ? "Every painting is ready"
            : `${completedCount} of ${expectedCount} paintings ready`}
        </p>
        <div
          className="h-3 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Paintings ready"
          aria-valuemin={0}
          aria-valuemax={expectedCount}
          aria-valuenow={completedCount}
        >
          <div
            className={cn(
              "h-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none",
              isComplete ? "bg-success" : "bg-primary"
            )}
            style={{ transform: `scaleX(${completedCount / expectedCount})` }}
          />
        </div>
      </div>

      <ul className="mx-auto flex max-w-3xl flex-wrap justify-center gap-3">
        {Array.from({ length: expectedCount }, (_, index) => (
          <PaintingSlot key={index} index={index} isReady={index < completedCount} />
        ))}
      </ul>
    </div>
  );
};

export default GeneratingPhase;
