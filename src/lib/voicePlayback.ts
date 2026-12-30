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
  audio?: HTMLAudioElement;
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

  if (!audioUrl) {
    speak();
  } else if (!audio) {
    fallBack();
  } else {
    audio.onerror = fallBack;
    audio.src = audioUrl;
    audio.play().catch(fallBack);
  }

  return () => {
    settled = true;
    if (audio) {
      audio.onerror = null;
      audio.pause();
      if (audio.readyState > 0) {
        try {
          audio.currentTime = 0;
        } catch (error) {
          console.warn("Could not rewind voice clip", error);
        }
      }
      audio.removeAttribute("src");
      audio.load();
    }
    if (canSpeak()) window.speechSynthesis.cancel();
  };
}
