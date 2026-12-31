import { useEffect, useState } from "react";

export function useSecondsLeft(phaseEndTime: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!phaseEndTime) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [phaseEndTime]);

  return phaseEndTime ? Math.max(0, Math.ceil((phaseEndTime - now) / 1000)) : 0;
}
