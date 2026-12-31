import { useEffect, useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingSpinner } from "@/components/ui/loading";
import { ArrowLeft } from "lucide-react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useGame } from "@/hooks/useGame";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { RoastHost } from "@/components/room/RoastHost";
import GameLayout from "@/features/game/GameLayout";
import GameTopBar from "@/features/game/GameTopBar";
import { useVotingTicks } from "@/hooks/useVotingTicks";

import {
  PromptPhase,
  GeneratingPhase,
  VotingPhase,
  ResultsPhase,
  WaitingPhase,
  GameOverPhase,
} from "@/utils/gamePhases";

const PHASE_ANNOUNCEMENTS: Record<string, string> = {
  prompt: "Write your prompt",
  generating: "Prompts are in. Painting the images",
  voting: "Time to vote",
  results: "Results are in",
  finished: "Game over. Final results",
};

function getAnnouncement(
  phase: string,
  round: number,
  secondsLeft: number,
  isTimed: boolean
): string {
  const canStillAct = phase === "prompt" || phase === "voting";
  if (canStillAct && isTimed && secondsLeft === 0) return "Time's up";
  if (canStillAct && secondsLeft > 0 && secondsLeft <= 5) return "5 seconds left";
  if (canStillAct && secondsLeft > 0 && secondsLeft <= 10) return "10 seconds left";
  const message = PHASE_ANNOUNCEMENTS[phase] ?? "Waiting for the next round";
  return phase === "finished" ? message : `Round ${round}: ${message}`;
}

export default function GameClient() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const leaveRoom = useMutation(api.rooms.players.leaveRoom);
  const isSignedIn = !!user && !user.isAnonymous;
  const homePath = isSignedIn ? "/app/dashboard" : "/";
  
  const {
    gameState,
    gameSummary,
    isFinished,
    currentPhase,
    timeRemaining,
    handleSubmitPrompt,
    handleSubmitVote,
    handlePlayAgain,
    isLoading
  } = useGame(roomId);
  
  const PhaseComponent = useMemo(() => {
    if (!currentPhase) return WaitingPhase;
    
    switch (currentPhase) {
      case "prompt":
        return PromptPhase;
      case "generating":
        return GeneratingPhase;
      case "voting":
        return VotingPhase;
      case "results":
      case "complete":
        return ResultsPhase;
      default:
        return WaitingPhase;
    }
  }, [currentPhase]);
  
  const phase = currentPhase === "complete" ? "results" : currentPhase;
  const phaseKey = `${gameState?.round?._id ?? ""}:${phase}`;
  useVotingTicks(phase === "voting", timeRemaining);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [phaseKey]);

  if (isLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  
  if (!gameState) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Card className="p-6">
          <h2 className="text-xl font-semibold mb-2">Game Not Found</h2>
          <p className="text-muted-foreground mb-4">This game doesn't exist or has ended.</p>
          <Button onClick={() => navigate(homePath)}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {isSignedIn ? "Back to Dashboard" : "Back to Home"}
          </Button>
        </Card>
      </div>
    );
  }
  
  const handleLeave = async () => {
    navigate(homePath);
    if (isFinished) return;

    try {
      await leaveRoom({ roomId: roomId as Id<"rooms"> });
    } catch (error) {
      console.error("Failed to leave game:", error);
      toast.error("We couldn't remove you from the game. You may still show as a player.");
    }
  };

  const currentRound = gameState.room.currentRound || 1;
  const roomCode = gameState.room.code || roomId?.slice(-6).toUpperCase() || "";
  const title = isFinished
    ? `Game Over — Room ${roomCode}`
    : `Game - Round ${currentRound}/${gameState.room.totalRounds}`;
  const description = isFinished
    ? `Final results and winning images for room ${roomCode}`
    : `Playing round ${currentRound} of ${gameState.room.totalRounds}`;
  const canonical = `${window.location.origin}/play/${roomId}`;
  
  return (
    <GameLayout>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
      </Helmet>

      <GameTopBar
        roomCode={roomCode}
        currentRound={currentRound}
        totalRounds={gameState.room.totalRounds}
        currentPhase={phase}
        timeRemaining={timeRemaining}
        players={gameState.players}
        onLeave={handleLeave}
      />
      <p className="sr-only" aria-live="polite" data-testid="phase-announcer">
        {getAnnouncement(phase, currentRound, timeRemaining, Boolean(gameState.round?.phaseEndTime))}
      </p>

      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 md:pt-6">
        {isFinished ? (
          <GameOverPhase
            roomId={roomId!}
            summary={gameSummary}
            onPlayAgain={handlePlayAgain}
          />
        ) : (
          <>
            <RoastHost
              roomKey={roomId}
              roundKey={gameState.round?._id}
              lines={gameState.round?.roastLines?.map((entry) => entry.line) ?? []}
              audioUrl={gameState.round?.roastAudioUrl}
              audioPending={gameState.round?.roastAudioStatus === "pending"}
            />
            <PhaseComponent
              roomId={roomId!}
              gameState={gameState}
              timeRemaining={timeRemaining}
              handleSubmitPrompt={handleSubmitPrompt}
              handleSubmitVote={handleSubmitVote}
            />
          </>
        )}
      </main>
    </GameLayout>
  );
}
