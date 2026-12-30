export function canSpeak(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}

export function startVoicePlayback({
  audio,
  audioUrl,
  lines,
  onAudioError,
}: {
  audio: HTMLAudioElement;
  audioUrl?: string;
  lines: string[];
  onAudioError: () => void;
}): () => void {
  let settled = false;

  const speak = () => {
    settled = true;
    if (!canSpeak()) return;
    window.speechSynthesis.cancel();
    for (const line of lines) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(line));
    }
  };
  const fallBack = () => {
    if (settled) return;
    onAudioError();
    speak();
  };

  if (audioUrl) {
    audio.onerror = fallBack;
    audio.src = audioUrl;
    audio.play().catch(fallBack);
  } else {
    speak();
  }

  return () => {
    settled = true;
    audio.onerror = null;
    audio.pause();
    audio.currentTime = 0;
    audio.src = "";
    if (canSpeak()) window.speechSynthesis.cancel();
  };
}
