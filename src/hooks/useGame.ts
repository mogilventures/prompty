import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import type { ComedyLens } from "../../convex/lib/comedyLens";
import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getConvexErrorMessage } from "@/lib/errors";
import { useSecondsLeft } from "./useSecondsLeft";

export function useGame(roomId: string | undefined) {
  const navigate = useNavigate();
  const wasFinishedRef = useRef(false);

  const gameState = useQuery(
    api.game.getGameState,
    roomId ? { roomId: roomId as Id<"rooms"> } : "skip"
  );

  const isFinished = gameState?.room?.status === "finished";
  const timeRemaining = useSecondsLeft(
    isFinished ? undefined : gameState?.round?.phaseEndTime
  );

  const gameSummary = useQuery(
    api.game.getGameSummary,
    roomId && isFinished ? { roomId: roomId as Id<"rooms"> } : "skip"
  );

  const submitPrompt = useMutation(api.game.submitPrompt);
  const submitVote = useMutation(api.game.submitVote);
  const playAgain = useMutation(api.game.playAgain);
  
  const handleSubmitPrompt = useCallback(async (prompt: string, lens?: ComedyLens) => {
    if (!roomId) return;
    
    try {
      await submitPrompt({
        roomId: roomId as Id<"rooms">,
        prompt: prompt.trim(),
        lens
      });
    } catch (error: unknown) {
      const errorMessage = getConvexErrorMessage(error, "Please try again");
      toast.error("Failed to submit prompt", { description: errorMessage });
      throw error;
    }
  }, [roomId, submitPrompt]);
  
  const handleSubmitVote = useCallback(async (imageId: Id<"generatedImages">) => {
    if (!roomId) return;
    
    try {
      await submitVote({
        roomId: roomId as Id<"rooms">,
        imageId
      });
    } catch (error: unknown) {
      const errorMessage = getConvexErrorMessage(error, "Please try again");
      toast.error("Failed to submit vote", { description: errorMessage });
      throw error;
    }
  }, [roomId, submitVote]);
  
  const handlePlayAgain = useCallback(async (): Promise<boolean> => {
    if (!roomId) return false;

    try {
      await playAgain({ roomId: roomId as Id<"rooms"> });
      return true;
    } catch (error: unknown) {
      const errorMessage = getConvexErrorMessage(error, "Could not start a rematch");
      toast.error("Failed to start rematch", { description: errorMessage });
      return false;
    }
  }, [roomId, playAgain]);

  useEffect(() => {
    if (gameState?.room?.status === "finished") {
      wasFinishedRef.current = true;
      return;
    }

    if (gameState?.room?.status === "waiting" && roomId) {
      if (wasFinishedRef.current) {
        wasFinishedRef.current = false;
        toast.success("Rematch ready!", { description: "Heading back to the room lobby..." });
      }
      navigate(`/room/${roomId}`, { replace: true });
    }
  }, [gameState?.room?.status, roomId, navigate]);

  const currentPhase = isFinished
    ? "finished"
    : gameState?.round?.status || "waiting";

  return {
    gameState,
    gameSummary,
    isFinished,
    currentPhase,
    timeRemaining,
    handleSubmitPrompt,
    handleSubmitVote,
    handlePlayAgain,
    isLoading: gameState === undefined,
  };
}
