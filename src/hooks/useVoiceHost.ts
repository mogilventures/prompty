import { useCallback, useEffect, useRef, useState } from "react";
import { setAudioMuted, useAudioMuted } from "@/lib/audioPrefs";
import { unlockGameSfx } from "@/lib/gameSfx";
import { canSpeak, startVoicePlayback } from "@/lib/voicePlayback";

const SILENT_CLIP =
  "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==";

interface VoiceHostOptions {
  roomKey: string | undefined;
  roundKey: string | number | undefined;
  lines: string[];
  audioUrl?: string;
  audioPending?: boolean;
}

export function useVoiceHost({
  roomKey,
  roundKey,
  lines,
  audioUrl,
  audioPending = false,
}: VoiceHostOptions) {
  const supported = canSpeak() || typeof Audio !== "undefined";
  const [unlocked, setUnlocked] = useState(false);
  const muted = useAudioMuted();
  const [failedAudioUrl, setFailedAudioUrl] = useState<string>();
  const audio = useRef<HTMLAudioElement>();
  const played = useRef("");
  const script = lines.join("\n");

  useEffect(() => {
    if (!script) {
      played.current = "";
      return;
    }
    if (!unlocked || muted || audioPending) return;
    const clip = JSON.stringify([roomKey, roundKey, script, audioUrl]);
    if (played.current === clip) return;
    played.current = clip;
    return startVoicePlayback({
      audio: audio.current,
      audioUrl,
      lines: script.split("\n"),
      onAudioError: () => setFailedAudioUrl(audioUrl),
    });
  }, [unlocked, muted, roomKey, roundKey, script, audioUrl, audioPending]);

  const unlock = useCallback(() => {
    if (typeof Audio !== "undefined") {
      audio.current ??= new Audio();
      audio.current.src = SILENT_CLIP;
      audio.current.play().catch(() => undefined);
    }
    if (canSpeak()) window.speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
    setUnlocked(true);
    setAudioMuted(false);
    unlockGameSfx();
  }, []);

  const toggleMute = useCallback(() => setAudioMuted(!muted), [muted]);

  const active = unlocked && !muted;
  const studio = active && audioUrl !== undefined && audioUrl !== failedAudioUrl;

  return { supported, unlocked, muted, studio, unlock, toggleMute };
}
