import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CONFETTI_COLORS } from "@/features/game/types";

function createPieces() {
  return Array.from({ length: 28 }, (_, id) => ({
    id,
    color: CONFETTI_COLORS[id % CONFETTI_COLORS.length],
    left: Math.random() * 100,
    delay: Math.random() * 0.25,
    drift: Math.random() * 16 - 8,
    spin: Math.random() * 540 - 270,
  }));
}

export function WinnerConfetti() {
  const reduceMotion = useReducedMotion() ?? false;
  const [pieces] = useState(createPieces);
  if (reduceMotion) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden="true">
      {pieces.map((piece) => (
        <motion.span
          key={piece.id}
          className="absolute -top-4 h-3 w-2 rounded-[2px]"
          style={{ backgroundColor: piece.color, left: `${piece.left}%` }}
          initial={{ opacity: 1, transform: "translate(0vw, 0vh) rotate(0deg)" }}
          animate={{
            opacity: [1, 1, 0],
            transform: `translate(${piece.drift}vw, 105vh) rotate(${piece.spin}deg)`,
          }}
          transition={{ duration: 1.6, delay: piece.delay, ease: [0.2, 0.6, 0.6, 1] }}
        />
      ))}
    </div>
  );
}
