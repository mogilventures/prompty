import { useState } from "react";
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
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-muted active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:bg-muted aria-pressed:text-muted-foreground"
      >
        <Icon className="h-[1.2em] w-[1.2em]" strokeWidth={2} aria-hidden="true" />
        {voice.unlocked ? "Mute voice host" : "Enable voice host"}
      </button>
      {voice.studio && <span className="text-[0.8em] text-primary">Studio Voice</span>}
    </div>
  );
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const PUNCHLINE_DELAY_MS = 950;

function RoastLine({ line, notBefore }: { line: string; notBefore: number }) {
  const reduceMotion = useReducedMotion() ?? false;
  const [delay] = useState(() => (reduceMotion ? 0 : Math.max(0, notBefore - Date.now()) / 1000));

  return (
    <motion.p
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "translateY(8px)" }}
      animate={reduceMotion ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
      transition={{ duration: 0.25, delay, ease: EASE_OUT }}
      className="text-pretty leading-tight [overflow-wrap:anywhere]"
    >
      {line}
    </motion.p>
  );
}

export function RoastBubble({
  lines,
  awaitingPunchline = false,
  className,
}: {
  lines: string[];
  awaitingPunchline?: boolean;
  className?: string;
}) {
  const [mountedAt] = useState(() => Date.now());
  if (lines.length === 0) return null;

  return (
    <figure
      className={cn("rounded-2xl border-2 border-primary bg-card p-4 text-card-foreground", className)}
      data-testid="roast-bubble"
    >
      <figcaption className="text-[0.7em] uppercase tracking-[0.18em] text-primary">
        AI Roast-Master
      </figcaption>
      <RoastLine key={lines[0]} line={lines[0]} notBefore={mountedAt} />
      {(lines.length > 1 || awaitingPunchline) && (
        <div className="min-h-[2.5em]">
          {lines.slice(1).map((line) => (
            <RoastLine key={line} line={line} notBefore={mountedAt + PUNCHLINE_DELAY_MS} />
          ))}
        </div>
      )}
    </figure>
  );
}

export function RoastHost(props: Parameters<typeof useVoiceHost>[0]) {
  const voice = useVoiceHost(props);
  const { lines, audioPending } = props;
  if (lines.length === 0) return null;

  return (
    <div className="space-y-2">
      <RoastBubble lines={lines} awaitingPunchline={audioPending} className="text-lg" />
      {!voice.unlocked && <VoiceToggle voice={voice} />}
    </div>
  );
}
