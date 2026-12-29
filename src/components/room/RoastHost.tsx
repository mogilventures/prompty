import { Mic, Volume2, VolumeX } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useVoiceHost } from "@/hooks/useVoiceHost";
import { cn } from "@/lib/utils";

export function VoiceToggle({
  voice,
  className,
}: {
  voice: ReturnType<typeof useVoiceHost>;
  className?: string;
}) {
  if (!voice.supported) return null;

  const Icon = !voice.unlocked ? Mic : voice.muted ? VolumeX : Volume2;
  const label = !voice.unlocked
    ? "Enable voice host"
    : voice.muted
      ? "Unmute host"
      : "Mute host";

  return (
    <button
      type="button"
      onClick={voice.unlocked ? voice.toggleMute : voice.unlock}
      className={cn(
        "inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-border bg-card px-4 py-2 text-foreground transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        className
      )}
    >
      <Icon className="h-[1.2em] w-[1.2em]" strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  );
}

export function RoastBubble({ lines, className }: { lines: string[]; className?: string }) {
  const reduceMotion = useReducedMotion();
  if (lines.length === 0) return null;

  return (
    <motion.figure
      key={lines.join("\n")}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
      className={cn("rounded-2xl border-2 border-primary bg-card p-4 text-card-foreground", className)}
      data-testid="roast-bubble"
    >
      <figcaption className="text-[0.7em] uppercase tracking-[0.18em] text-primary">
        AI Roast-Master
      </figcaption>
      {lines.map((line) => (
        <p key={line} className="text-pretty leading-tight">
          {line}
        </p>
      ))}
    </motion.figure>
  );
}

export function RoastHost({ lines, scope }: { lines: string[]; scope: string }) {
  const voice = useVoiceHost(lines, scope);
  if (lines.length === 0) return null;

  return (
    <div className="space-y-2">
      <RoastBubble lines={lines} className="text-xl" />
      <VoiceToggle voice={voice} />
    </div>
  );
}
