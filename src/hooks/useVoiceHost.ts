import { useCallback, useEffect, useRef, useState } from "react";

const MUTE_KEY = "prompty-voice-muted";

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (error) {
    console.warn("Could not save voice preference", error);
  }
}

export function useVoiceHost(lines: string[], scope: string) {
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;
  const [unlocked, setUnlocked] = useState(false);
  const [muted, setMuted] = useState(readMuted);
  const spoken = useRef("");
  const script = lines.join("\n");

  useEffect(() => {
    if (!script) {
      spoken.current = "";
      return;
    }
    if (!supported || !unlocked || muted || spoken.current === script) return;
    spoken.current = script;
    window.speechSynthesis.cancel();
    for (const line of script.split("\n")) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(line));
    }
  }, [supported, unlocked, muted, script]);

  useEffect(
    () => () => {
      if (supported) window.speechSynthesis.cancel();
    },
    [supported, script, scope]
  );

  const unlock = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
    setUnlocked(true);
    setMuted(false);
    saveMuted(false);
  }, [supported]);

  const toggleMute = useCallback(() => {
    if (!muted) window.speechSynthesis.cancel();
    saveMuted(!muted);
    setMuted(!muted);
  }, [muted]);

  return { supported, unlocked, muted, unlock, toggleMute };
}
