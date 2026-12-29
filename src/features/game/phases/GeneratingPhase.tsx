import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Check, EyeOff, Loader2, Sparkles, Zap } from "lucide-react";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface GeneratingPhaseProps {
  roomId: string;
  gameState: {
    room: {
      status: string;
      currentRound?: number;
      totalRounds: number;
    };
    round?: {
      _id: string;
      status: string;
      phaseEndTime?: number;
      question: string;
      generationExpectedCount?: number;
      generationCompletedCount?: number;
    };
    players: Array<{
      _id: string;
      displayName: string;
      score: number;
      hasSubmitted: boolean;
      hasVoted: boolean;
      isBot?: boolean;
    }>;
    images: Array<{
      _id: string;
      promptId: string;
      imageUrl: string;
      promptText: string;
      voteCount: number;
      isWinner: boolean;
      isOwn: boolean;
    }>;
    myPrompt?: string;
    myVote?: string;
  };
  timeRemaining: number;
  onPhaseComplete?: () => void;
}

const LOADING_MESSAGES = [
  "Painting all prompts in parallel...",
  "Mixing pixels with chaos...",
  "Developing anonymous mystery cards...",
  "Consulting the digital muse...",
  "Sealing entries for blind voting...",
  "Calibrating comedy sensors...",
];

const GeneratingPhase: React.FC<GeneratingPhaseProps> = ({
  gameState,
  timeRemaining,
}) => {
  const { players } = gameState;
  const reduceMotion = useReducedMotion() ?? false;
  const [messageIndex, setMessageIndex] = useState(0);

  const expectedCount = Math.max(
    1,
    gameState.round?.generationExpectedCount ?? players.length
  );
  const completedCount = Math.min(
    expectedCount,
    Math.max(0, gameState.round?.generationCompletedCount ?? 0)
  );
  const progress = expectedCount > 0 ? (completedCount / expectedCount) * 100 : 0;
  const isComplete = completedCount >= expectedCount && expectedCount > 0;
  const isNearComplete = isComplete || timeRemaining <= 2;

  const slotIndices = useMemo(
    () => Array.from({ length: expectedCount }, (_, index) => index),
    [expectedCount]
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 2200);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className="space-y-6 relative overflow-hidden"
      data-testid="generating-phase"
    >
      <div className="text-center space-y-3 relative z-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 border border-primary/40 bg-primary/10 text-xs font-mono uppercase tracking-wider text-primary">
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
          Prompts Sealed · Anonymous Until Voting
        </div>

        <h2 className="text-xl md:text-2xl font-display tracking-wide flex items-center justify-center gap-3">
          <Sparkles className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
          <span>Generating AI Masterpieces</span>
          <Sparkles className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
        </h2>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={messageIndex}
            initial={reduceMotion ? undefined : { opacity: 0, y: 8 }}
            animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="text-base text-muted-foreground flex items-center justify-center gap-2"
          >
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
            <span>{LOADING_MESSAGES[messageIndex]}</span>
          </motion.div>
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {isComplete && (
            <motion.div
              key="all-ready"
              initial={reduceMotion ? undefined : { opacity: 0, scale: 0.94 }}
              animate={reduceMotion ? undefined : { opacity: 1, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="text-base font-semibold text-success flex items-center justify-center gap-2"
              role="status"
            >
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>All masterpieces ready! Opening the voting arena...</span>
            </motion.div>
          )}
          {!isComplete && isNearComplete && (
            <motion.div
              key="almost-ready"
              initial={reduceMotion ? undefined : { opacity: 0, scale: 0.94 }}
              animate={reduceMotion ? undefined : { opacity: 1, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="text-base font-semibold text-primary flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>Get ready to vote!</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="space-y-2 relative z-10">
        <div className="flex justify-between items-center text-sm">
          <span className="font-medium">
            {isComplete ? "Generation Complete" : "Live Arrival Progress"}
          </span>
          <span
            className="text-muted-foreground font-mono font-bold tabular-nums"
            data-testid="generation-counter"
          >
            {completedCount}/{expectedCount} arrived
          </span>
        </div>
        <div className="h-3 bg-muted border-2 border-foreground rounded-none overflow-hidden">
          <motion.div
            className={`h-full ${
              isComplete ? "bg-success" : "bg-primary"
            }`}
            initial={false}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>
            {isComplete
              ? "Transitioning to voting..."
              : "Up to 6 images rendering in parallel"}
          </span>
          <span>
            {isComplete ? "Ready" : `Safety timer: ${timeRemaining}s`}
          </span>
        </div>
      </div>

      <div className="space-y-3 relative z-10">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {slotIndices.map((slotIndex) => {
            const isArrived = slotIndex < completedCount;
            const slotNumber = slotIndex + 1;

            return (
              <div
                key={slotIndex}
                className="space-y-2"
                data-testid={`generation-slot-${slotNumber}`}
                data-arrived={isArrived ? "true" : "false"}
              >
                <div className="relative aspect-square" style={{ perspective: 900 }}>
                  <AnimatePresence mode="wait" initial={false}>
                    {isArrived ? (
                      <motion.div
                        key="arrived"
                        initial={
                          reduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, rotateY: -78, scale: 0.94 }
                        }
                        animate={
                          reduceMotion
                            ? { opacity: 1 }
                            : { opacity: 1, rotateY: 0, scale: 1 }
                        }
                        transition={{ duration: 0.28, ease: EASE_OUT }}
                        className="absolute inset-0 border-2 border-success bg-success/15 flex flex-col items-center justify-center p-3 text-center gap-2 outline outline-1 -outline-offset-4 outline-[oklch(0_0_0_/_0.1)] dark:outline-[oklch(1_0_0_/_0.1)]"
                      >
                        <div className="w-10 h-10 bg-success text-success-foreground border-2 border-foreground flex items-center justify-center">
                          <Check className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <span className="font-mono text-xs font-bold uppercase tracking-wider text-success">
                          Sealed &amp; Ready
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                          Mystery Card #{slotNumber}
                        </span>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="pending"
                        initial={false}
                        exit={
                          reduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, rotateY: 78, scale: 0.94 }
                        }
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="absolute inset-0 border-2 border-foreground/70 bg-muted flex flex-col items-center justify-center p-3 text-center gap-2 overflow-hidden"
                      >
                        {!reduceMotion && (
                          <motion.div
                            className="absolute inset-x-0 h-0.5 bg-primary/60"
                            animate={{ top: ["0%", "100%"] }}
                            transition={{
                              duration: 1.6,
                              repeat: Infinity,
                              delay: (slotIndex % 4) * 0.25,
                              ease: "linear",
                            }}
                          />
                        )}
                        <Loader2
                          className="w-6 h-6 animate-spin text-primary"
                          aria-hidden="true"
                        />
                        <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                          Slot #{slotNumber}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="text-center">
                  <p className="text-xs font-mono font-semibold tabular-nums">
                    {isArrived ? `Artwork #${slotNumber} Arrived` : `Rendering #${slotNumber}...`}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default GeneratingPhase;
