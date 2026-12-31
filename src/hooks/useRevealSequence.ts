import { useCallback, useEffect, useState } from "react";
import { playGameSfx } from "@/lib/gameSfx";
import { getRevealSlotMs } from "@/lib/revealTiming";

const INTERACTIVE = "button, a, input, textarea, [role='dialog'], [role='menu']";

function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE) !== null;
}

export function useRevealSequence({
  count,
  phaseEndTime,
  disabled = false,
}: {
  count: number;
  phaseEndTime: number | undefined;
  disabled?: boolean;
}) {
  const [slotMs] = useState(() =>
    disabled || !phaseEndTime ? 0 : getRevealSlotMs(count, phaseEndTime - Date.now())
  );
  const [index, setIndex] = useState(0);
  const isRevealing = slotMs > 0 && index < count;
  const skip = useCallback(() => setIndex(Infinity), []);

  useEffect(() => {
    if (!isRevealing) return;
    playGameSfx("whoosh");
    const timer = setTimeout(() => setIndex((current) => current + 1), slotMs);
    return () => clearTimeout(timer);
  }, [isRevealing, index, slotMs]);

  useEffect(() => {
    if (!isRevealing) return;
    const onClick = (event: MouseEvent) => {
      if (!isInteractive(event.target)) skip();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.key !== " " && event.key !== "Enter") || isInteractive(event.target)) return;
      event.preventDefault();
      skip();
    };
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isRevealing, skip]);

  return { index, isRevealing, skip };
}
