export {
  startGame,
  ensureQuestionCards,
  initializeGame,
  endGame,
  playAgain,
} from "./game/lifecycle";

export { transitionPhase } from "./game/phases";

export { submitPrompt, checkAllPlayersSubmitted } from "./game/prompts";

export { submitVote, checkAllPlayersVoted } from "./game/voting";

export {
  storeGeneratedImage,
  storeImageError,
  markGenerationComplete,
  markGenerationFailed,
  incrementGenerationProgress,
  checkAllImagesGenerated,
  verifyAndTriggerGeneration,
  getRoundData,
  getPromptsForRound,
  lookupAndTouchImageCache,
  storeImageCache,
  getQuotaUsageAndEntitlement,
  recordGenerationLedger,
  reserveGenerationSlots,
  finalizeGenerationReservation,
} from "./game/generation";

export { calculateScores } from "./game/scoring";

export { startNextRound } from "./game/rounds";

export { getGameState, getGameSummary } from "./game/state";
