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

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <button
        type="button"
        onClick={voice.unlocked ? voice.toggleMute : voice.unlock}
        aria-pressed={voice.unlocked ? voice.muted : undefined}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-border bg-card px-4 py-2 text-foreground transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:bg-muted aria-pressed:text-muted-foreground"
      >
        <Icon className="h-[1.2em] w-[1.2em]" strokeWidth={2} aria-hidden="true" />
        {voice.unlocked ? "Mute voice host" : "Enable voice host"}
      </button>
      {voice.studio && <span className="text-[0.8em] text-primary">Studio Voice</span>}
    </div>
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

export function RoastHost(props: Parameters<typeof useVoiceHost>[0]) {
  const voice = useVoiceHost(props);
  const { lines } = props;
  if (lines.length === 0) return null;

  return (
    <div className="space-y-2">
      <RoastBubble lines={lines} className="text-xl" />
      <VoiceToggle voice={voice} />
    </div>
  );
}
