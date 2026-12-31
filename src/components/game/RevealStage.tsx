import { motion, useReducedMotion } from "framer-motion";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import { PixelDevelopImage } from "@/components/game/PixelDevelopImage";
import { cn } from "@/lib/utils";

interface RevealStageProps {
  question: string;
  image: { _id: string; imageUrl: string; error?: string; promptText: string };
  position: number;
  total: number;
  onSkip: () => void;
  className?: string;
  imageClassName: string;
}

export function RevealStage({
  question,
  image,
  position,
  total,
  onSkip,
  className,
  imageClassName,
}: RevealStageProps) {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <div
      className={cn(
        "flex cursor-pointer select-none flex-col items-center justify-center gap-[0.8em] text-center",
        className
      )}
      data-testid="reveal-stage"
    >
      <PhaseHeading className="max-w-[30em] text-[1em] text-muted-foreground md:text-[1em]">
        {question}
      </PhaseHeading>
      <PixelDevelopImage
        key={image._id}
        src={image.imageUrl}
        error={image.error}
        alt={`Submission ${position} of ${total}`}
        className={cn("shrink-0 rounded-2xl", imageClassName)}
      />
      <motion.p
        key={`${image._id}-punchline`}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "translateY(8px)" }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.25, delay: reduceMotion ? 0 : 0.7, ease: [0.23, 1, 0.32, 1] }}
        className="min-h-[2.4em] max-w-[26em] text-balance font-display text-[1.25em] leading-tight [overflow-wrap:anywhere]"
      >
        {image.promptText}
      </motion.p>
      <button
        type="button"
        onClick={onSkip}
        data-testid="skip-reveal-button"
        className="min-h-11 rounded-lg px-4 text-[max(0.875rem,0.6em)] tabular-nums text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {position} of {total} · Tap to skip
      </button>
    </div>
  );
}
