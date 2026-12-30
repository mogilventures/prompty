import React, { useMemo, Suspense, lazy } from "react";
import { Helmet } from "react-helmet-async";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/8bit/button";
import { Card } from "@/components/ui/8bit/card";
import { LoadingSpinner } from "@/components/ui/loading";
import { ArrowLeft } from "lucide-react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useGame } from "@/hooks/useGame";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { RoastHost } from "@/components/room/RoastHost";

import {
  PromptPhase,
  GeneratingPhase,
  VotingPhase,
  ResultsPhase,
  WaitingPhase,
  GameOverPhase,
} from "@/utils/gamePhases";

const GameTopBar = lazy(() => import("@/features/game/GameTopBar"));
const PlayerSidebar = lazy(() => import("@/features/game/PlayerSidebar"));
const GameLayout = lazy(() => import("@/features/game/GameLayout"));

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
    generationProgress,
    handleSubmitPrompt,
    handleSubmitVote,
    handlePlayAgain,
    isLoading
  } = useGame(roomId);
  
  const PhaseComponent = useMemo(() => {
    if (!currentPhase) return WaitingPhase;
    
    switch (currentPhase) {
      case "prompt":
      case "prompting":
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
  
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  
  if (!gameState) {
    return (
      <div className="min-h-screen flex items-center justify-center">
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

  const roomCode = gameState.room.code || roomId?.slice(-6).toUpperCase() || "";
  const title = isFinished
    ? `Game Over — Room ${roomCode}`
    : `Game - Round ${gameState.room.currentRound || 1}/${gameState.room.totalRounds}`;
  const description = isFinished
    ? `Final results and winning images for room ${roomCode}`
    : `Playing round ${gameState.room.currentRound || 1} of ${gameState.room.totalRounds}`;
  const canonical = `${window.location.origin}/play/${roomId}`;
  
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
      </Helmet>

      <Suspense fallback={<LoadingSpinner />}>
        <GameLayout>
          <Suspense fallback={<div className="h-16 bg-muted animate-pulse" />}>
            <GameTopBar
              roomCode={roomCode}
              currentRound={gameState.room.currentRound || gameState.room.totalRounds || 1}
              totalRounds={gameState.room.totalRounds || 5}
              onLeave={handleLeave}
            />
          </Suspense>
          
          <main className="container mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {isFinished ? (
              <section className="lg:col-span-12 min-w-0">
                <GameOverPhase
                  roomId={roomId!}
                  summary={gameSummary}
                  onPlayAgain={handlePlayAgain}
                />
              </section>
            ) : (
              <>
                <section className="lg:col-span-8 min-w-0 space-y-4">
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
                </section>
                
                <aside className="lg:col-span-4 min-w-0">
                  <Suspense fallback={<div className="h-32 bg-muted animate-pulse rounded" />}>
                    <PlayerSidebar
                      players={gameState.players}
                      currentPhase={currentPhase}
                      timeRemaining={timeRemaining}
                      generationProgress={generationProgress}
                    />
                  </Suspense>
                </aside>
              </>
            )}
          </main>
        </GameLayout>
      </Suspense>
    </div>
  );
}
