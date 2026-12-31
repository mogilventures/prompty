import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface JoinedSentenceProps extends HTMLAttributes<HTMLSpanElement> {
  question: string;
  punchline: string;
}

export function JoinedSentence({ question, punchline, className, ...props }: JoinedSentenceProps) {
  return (
    <span
      className={cn("block text-pretty leading-snug [overflow-wrap:anywhere]", className)}
      {...props}
    >
      <span className="text-[0.8em] font-medium text-muted-foreground">{question}</span>{" "}
      <strong className="font-display text-[1.1em] text-foreground">{punchline}</strong>
    </span>
  );
}
