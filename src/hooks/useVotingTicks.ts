import { useEffect } from "react";
import { playGameSfx } from "@/lib/gameSfx";

export function useVotingTicks(isVoting: boolean, secondsLeft: number): void {
  useEffect(() => {
    if (isVoting && secondsLeft > 0 && secondsLeft <= 5) playGameSfx("tick");
  }, [isVoting, secondsLeft]);
}
