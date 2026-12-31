import { useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

const POSES = [
  { rotate: -2.5, x: 0, y: 0 },
  { rotate: 4, x: 22, y: -6 },
  { rotate: -7, x: -8, y: 8 },
  { rotate: 7, x: 40, y: 10 },
] as const;

const DEAL_SPRING = { type: "spring", duration: 0.35, bounce: 0.08 } as const;
const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 350;

const formatPosition = (position: number) => String(position).padStart(2, "0");

interface PhotoPrint {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
}

interface PhotoPrintStackProps {
  prints: ReadonlyArray<PhotoPrint>;
  activeIndex: number;
  onDeal: (step: 1 | -1) => void;
  className?: string;
}

export const PhotoPrintStack = ({
  prints,
  activeIndex,
  onDeal,
  className,
}: PhotoPrintStackProps) => {
  const reduceMotion = useReducedMotion();
  const wasDragged = useRef(false);
  const total = prints.length;

  return (
    <button
      type="button"
      data-testid="photo-print-stack"
      aria-label={`Deal next print. Showing ${activeIndex + 1} of ${total}: ${prints[activeIndex].alt}`}
      aria-keyshortcuts="ArrowRight ArrowLeft"
      onPointerDown={() => {
        wasDragged.current = false;
      }}
      onClick={(event) => {
        if (event.detail > 0 && wasDragged.current) return;
        onDeal(1);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        onDeal(event.key === "ArrowRight" ? 1 : -1);
      }}
      className={cn(
        "group relative isolate grid cursor-grab touch-pan-y select-none text-left focus-visible:outline-none active:cursor-grabbing",
        className
      )}
    >
      {prints.map((print, index) => {
        const depth = (index - activeIndex + total) % total;
        const isFront = depth === 0;
        return (
          <motion.span
            key={print.id}
            initial={false}
            animate={POSES[depth]}
            transition={reduceMotion ? { duration: 0 } : DEAL_SPRING}
            drag={isFront && !reduceMotion ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.7}
            onDragStart={() => {
              wasDragged.current = true;
            }}
            onDragEnd={(_, { offset, velocity }) => {
              if (Math.abs(offset.x) > SWIPE_DISTANCE || Math.abs(velocity.x) > SWIPE_VELOCITY) {
                onDeal(1);
              }
            }}
            style={{ zIndex: total - depth }}
            className={cn(
              "relative col-start-1 row-start-1 block rounded-[4px] bg-[#faf7f0] p-2.5 pb-10 shadow-[0_1px_2px_oklch(0_0_0/0.3),0_18px_36px_-14px_oklch(0_0_0/0.5)]",
              isFront &&
                "group-focus-visible:outline group-focus-visible:outline-[3px] group-focus-visible:outline-offset-4 group-focus-visible:outline-ink"
            )}
          >
            <img
              src={print.src}
              alt={print.alt}
              width={1024}
              height={1024}
              draggable={false}
              decoding="async"
              className="pointer-events-none aspect-square w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)]"
            />
            {isFront && (
              <span className="absolute inset-x-3 bottom-0 flex h-10 items-center justify-between text-ink">
                <span className="font-mono text-xs tabular-nums">
                  {formatPosition(index + 1)} / {formatPosition(total)}
                </span>
                <span className="text-sm font-medium">Deal next →</span>
              </span>
            )}
          </motion.span>
        );
      })}
    </button>
  );
};

export default PhotoPrintStack;
