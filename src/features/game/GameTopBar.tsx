import React, { useState } from "react";
import { Bot, Check, LogOut, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { BotBadge } from "@/components/game/BotBadge";
import { SoundToggle } from "@/components/game/SoundToggle";
import { cn } from "@/lib/utils";
import { GAME_CONFIG, type Player } from "./types";

function PhaseTimer({ secondsLeft }: { secondsLeft: number }) {
  return (
    <span
      role="timer"
      aria-label={`${secondsLeft} seconds left`}
      data-testid="phase-timer"
      className={cn(
        "min-w-16 rounded-xl px-3 py-1.5 text-center font-mono text-lg font-bold leading-none tabular-nums transition-colors duration-150",
        secondsLeft <= 5
          ? "bg-destructive text-destructive-foreground"
          : secondsLeft <= GAME_CONFIG.TIME_WARNING_THRESHOLD
            ? "bg-warning text-warning-foreground"
            : "bg-secondary text-secondary-foreground"
      )}
    >
      {Math.floor(secondsLeft / 60)}:{(secondsLeft % 60).toString().padStart(2, "0")}
    </span>
  );
}

function PlayerStatusChips({ players, phase }: { players: Player[]; phase: "prompt" | "voting" }) {
  const doneLabel = phase === "prompt" ? "submitted" : "voted";

  return (
    <ul
      className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]"
      aria-label="Player status"
      data-testid="player-status-chips"
    >
      {players.map((player) => {
        const isDone = phase === "prompt" ? player.hasSubmitted : player.hasVoted;
        return (
          <li
            key={player._id}
            title={player.displayName}
            className={cn(
              "flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-full border px-2 text-xs font-semibold transition-colors duration-150",
              isDone
                ? "border-success bg-success/15 text-success"
                : "border-border bg-muted text-muted-foreground"
            )}
          >
            <span aria-hidden="true">
              {isDone ? (
                <Check className="h-3.5 w-3.5" />
              ) : player.isBot ? (
                <Bot className="h-3.5 w-3.5" />
              ) : (
                <span className="sm:hidden">{player.displayName.charAt(0).toUpperCase()}</span>
              )}
            </span>
            <span className="sr-only sm:not-sr-only sm:max-w-28 sm:truncate">
              {player.displayName}
            </span>
            <span className="sr-only">{isDone ? doneLabel : "still going"}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ScoreboardSheet({ players }: { players: Player[] }) {
  const ranked = [...players].sort((a, b) => b.score - a.score);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open scoreboard" data-testid="scoreboard-trigger">
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-xl">Scoreboard</SheetTitle>
          <SheetDescription>Standings for {players.length} players</SheetDescription>
        </SheetHeader>
        <ol className="mt-4 space-y-2">
          {ranked.map((player) => (
            <li
              key={player._id}
              className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium">{player.displayName}</span>
                {player.isBot && <BotBadge />}
              </span>
              <span className="shrink-0 font-bold tabular-nums">{player.score}</span>
            </li>
          ))}
        </ol>
      </SheetContent>
    </Sheet>
  );
}

interface Props {
  roomCode: string;
  currentRound: number;
  totalRounds: number;
  currentPhase: string;
  timeRemaining: number;
  players: Player[];
  onLeave: () => void;
}

const GameTopBar: React.FC<Props> = ({
  roomCode,
  currentRound,
  totalRounds,
  currentPhase,
  timeRemaining,
  players,
  onLeave,
}) => {
  const [isConfirmingLeave, setIsConfirmingLeave] = useState(false);
  const isFinished = currentPhase === "finished";
  const isTimed =
    currentPhase === "prompt" || currentPhase === "voting" || currentPhase === "results";

  return (
    <header
      className="sticky top-0 z-30 border-b border-border bg-background pt-[env(safe-area-inset-top)]"
      data-testid="game-hud"
    >
      <div className="mx-auto grid max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2">
        <div className="min-w-0 leading-tight">
          <p className="truncate font-mono text-sm font-bold tracking-[0.08em]">
            <span className="sr-only">Room </span>
            {roomCode}
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {isFinished ? "Game over" : `Round ${currentRound} / ${totalRounds}`}
          </p>
        </div>

        <div>{isTimed && <PhaseTimer secondsLeft={timeRemaining} />}</div>

        <div className="-mr-2 flex items-center justify-end">
          <SoundToggle />
          {!isFinished && <ScoreboardSheet players={players} />}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Leave game"
            data-testid="leave-game-button"
            onClick={() => (isFinished ? onLeave() : setIsConfirmingLeave(true))}
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {(currentPhase === "prompt" || currentPhase === "voting") && (
        <PlayerStatusChips players={players} phase={currentPhase} />
      )}

      <Dialog open={isConfirmingLeave} onOpenChange={setIsConfirmingLeave}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Leave this game?</DialogTitle>
            <DialogDescription>
              The round keeps going without you, and you may not be able to rejoin until it ends.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfirmingLeave(false)}>
              Keep playing
            </Button>
            <Button variant="destructive" onClick={onLeave} data-testid="confirm-leave-button">
              Leave game
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  );
};

export default GameTopBar;
