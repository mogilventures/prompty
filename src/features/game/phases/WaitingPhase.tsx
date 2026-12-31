import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bot } from "lucide-react";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import type { BasePhaseProps } from "@/features/game/types";

const WaitingPhase: React.FC<BasePhaseProps> = ({ gameState }) => {
  const reduceMotion = useReducedMotion() ?? false;
  const { players } = gameState;

  return (
    <div
      className="flex min-h-[50dvh] flex-col items-center justify-center gap-6 text-center"
      data-testid="waiting-phase"
    >
      <div className="space-y-2">
        <PhaseHeading>Next question coming right up</PhaseHeading>
        <p className="text-muted-foreground">
          {players.length === 1
            ? "Stretch those thumbs. You're in."
            : `${players.length} players in. Stretch those thumbs.`}
        </p>
      </div>
      <ul className="flex max-w-2xl flex-wrap justify-center gap-2">
        <AnimatePresence>
          {players.map((player, index) => (
            <motion.li
              key={player._id}
              initial={{ opacity: 0, transform: reduceMotion ? "scale(1)" : "scale(0.9)" }}
              animate={{ opacity: 1, transform: "scale(1)" }}
              exit={{ opacity: 0 }}
              transition={{
                type: "spring",
                duration: 0.35,
                bounce: 0.2,
                delay: reduceMotion ? 0 : index * 0.05,
              }}
              className="flex max-w-full items-center gap-2 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-4"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-primary-foreground"
                aria-hidden="true"
              >
                {player.isBot ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  player.displayName.charAt(0).toUpperCase()
                )}
              </span>
              <span className="truncate font-medium">{player.displayName}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
};

export default WaitingPhase;
