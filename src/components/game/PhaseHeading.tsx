import { useEffect, useRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function PhaseHeading({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={cn(
        "text-balance font-display text-2xl leading-tight outline-none [overflow-wrap:anywhere] md:text-3xl",
        className
      )}
      {...props}
    />
  );
}
