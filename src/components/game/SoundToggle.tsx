import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAudioMuted, useAudioMuted } from "@/lib/audioPrefs";
import { playGameSfx } from "@/lib/gameSfx";

export function SoundToggle() {
  const muted = useAudioMuted();
  const Icon = muted ? VolumeX : Volume2;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Mute game sound"
      aria-pressed={muted}
      onClick={() => {
        setAudioMuted(!muted);
        playGameSfx("pop");
      }}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </Button>
  );
}
