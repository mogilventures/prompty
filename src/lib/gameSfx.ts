import { isAudioMuted } from "./audioPrefs";

export type GameSfx = "pop" | "tick" | "whoosh" | "chord";

interface Note {
  type: OscillatorType;
  from: number;
  to: number;
  delay: number;
  duration: number;
  gain: number;
}

const SFX_NOTES: Record<GameSfx, Note[]> = {
  pop: [{ type: "sine", from: 320, to: 720, delay: 0, duration: 0.09, gain: 0.16 }],
  tick: [{ type: "triangle", from: 1100, to: 880, delay: 0, duration: 0.045, gain: 0.08 }],
  whoosh: [
    { type: "sine", from: 140, to: 620, delay: 0, duration: 0.32, gain: 0.07 },
    { type: "triangle", from: 210, to: 930, delay: 0.03, duration: 0.29, gain: 0.03 },
  ],
  chord: [523.25, 659.25, 783.99, 1046.5].map((frequency, index) => ({
    type: "triangle" as const,
    from: frequency,
    to: frequency,
    delay: index * 0.06,
    duration: 0.7,
    gain: 0.08,
  })),
};

let context: AudioContext | undefined;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getContext(): AudioContext | undefined {
  if (typeof AudioContext === "undefined") return undefined;
  context ??= new AudioContext();
  return context;
}

function scheduleNotes(audio: AudioContext, notes: Note[]): void {
  for (const note of notes) {
    const start = audio.currentTime + note.delay;
    const end = start + note.duration;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();

    oscillator.type = note.type;
    oscillator.frequency.setValueAtTime(note.from, start);
    oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(note.gain, start + 0.01);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(envelope);
    envelope.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  }
}

export function unlockGameSfx(): void {
  if (isAudioMuted() || prefersReducedMotion()) return;
  const audio = getContext();
  if (audio?.state === "suspended") void audio.resume().catch(() => undefined);
}

export function playGameSfx(sfx: GameSfx): void {
  if (isAudioMuted() || prefersReducedMotion()) return;
  try {
    const audio = getContext();
    if (!audio) return;
    if (audio.state === "running") {
      scheduleNotes(audio, SFX_NOTES[sfx]);
      return;
    }
    if (typeof navigator !== "undefined" && navigator.userActivation?.isActive === false) return;
    void audio
      .resume()
      .then(() => scheduleNotes(audio, SFX_NOTES[sfx]))
      .catch(() => undefined);
  } catch (error) {
    console.warn("Could not play sound effect", error);
  }
}
