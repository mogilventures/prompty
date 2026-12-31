import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { playGameSfx } from "@/lib/gameSfx";
import { ImpactStyle, triggerWebHaptic } from "@/lib/haptics";

export const SPOTLIGHT_STEP = { votes: 1, winner: 2, author: 3, scores: 4 } as const;

const STEP_DELAYS_MS = [150, 400, 700, 1200];

export function useWinnerSpotlight(hasWinner: boolean): number {
  const reduceMotion = useReducedMotion() ?? false;
  const [timedStep, setTimedStep] = useState(0);
  const step = reduceMotion ? STEP_DELAYS_MS.length : timedStep;
  const crowned = hasWinner && step >= SPOTLIGHT_STEP.author;

  useEffect(() => {
    const timers = STEP_DELAYS_MS.map((delay, index) =>
      setTimeout(() => setTimedStep(index + 1), delay)
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (!crowned) return;
    playGameSfx("chord");
    triggerWebHaptic(ImpactStyle.Heavy);
  }, [crowned]);

  return step;
}
