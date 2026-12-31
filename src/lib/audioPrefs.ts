import { useSyncExternalStore } from "react";

const MUTE_KEY = "prompty-voice-muted";
const listeners = new Set<() => void>();
let memoryMuted = false;

export function isAudioMuted(): boolean {
  try {
    const stored = localStorage.getItem(MUTE_KEY);
    return stored === null ? memoryMuted : stored === "1";
  } catch {
    return memoryMuted;
  }
}

export function setAudioMuted(muted: boolean): void {
  memoryMuted = muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (error) {
    console.warn("Could not save audio preference", error);
  }
  listeners.forEach((notify) => notify());
}

function subscribeAudioMuted(notify: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === MUTE_KEY) notify();
  };
  listeners.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAudioMuted(): boolean {
  return useSyncExternalStore(subscribeAudioMuted, isAudioMuted, () => false);
}
