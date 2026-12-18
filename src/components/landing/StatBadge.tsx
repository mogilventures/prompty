import { motion, useReducedMotion } from "framer-motion";
import { LucideIcon } from "lucide-react";
import CountUp from "@/components/animation/CountUp";
import { cn } from "@/lib/utils";

interface StatBadgeProps {
  icon: LucideIcon;
  value: number | string;
  label: string;
  delay?: number;
  className?: string;
}

export const StatBadge = ({
  icon: Icon,
  value,
  label,
  delay = 0,
  className,
}: StatBadgeProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.28,
        delay,
        ease: [0.23, 1, 0.32, 1],
      }}
      className={cn(
        "group relative border-2 border-border bg-card/80 backdrop-blur-sm rounded-lg p-4 text-center",
        "transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg hover:border-primary/50",
        "motion-reduce:transform-none",
        className
      )}
    >
      {/* Corner pixel decorations */}
      <div className="absolute top-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px -translate-y-px" aria-hidden="true" />
      <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px -translate-y-px" aria-hidden="true" />
      <div className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px translate-y-px" aria-hidden="true" />
      <div className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px translate-y-px" aria-hidden="true" />

      <Icon
        className="mx-auto mb-2 text-primary transition-transform duration-200 ease-out group-hover:scale-110"
        size={24}
        strokeWidth={2}
        aria-hidden="true"
      />
      <div
        className={cn(
          "font-display text-xl md:text-2xl text-foreground tabular-nums",
          !reduceMotion && typeof value === "number" && "animate-stat-pulse"
        )}
      >
        {typeof value === "number" ? (
          <CountUp key={value} end={value} delay={delay + 0.15} />
        ) : (
          value
        )}
      </div>
      <p className="text-sm text-muted-foreground mt-1">{label}</p>
    </motion.div>
  );
};

export default StatBadge;
