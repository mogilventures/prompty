export interface Player {
  _id: string;
  displayName: string;
  score: number;
  hasSubmitted: boolean;
  hasVoted: boolean;
  isBot?: boolean;
  botPersona?: string;
}

export interface GameImage {
  _id: string;
  promptId: string;
  imageUrl: string;
  error?: string;
  promptText: string;
  authorPlayerId?: string;
  authorName?: string;
  authorIsBot?: boolean;
  voteCount: number;
  isWinner: boolean;
  isOwn: boolean;
}

export interface RoundInfo {
  _id: string;
  status: string;
  phaseEndTime?: number;
  question: string;
  generationExpectedCount?: number;
  generationCompletedCount?: number;
  generationError?: string;
  roastAudioUrl?: string;
  roastAudioStatus?: "pending" | "ready" | "failed" | "unavailable";
}

export interface RoomInfo {
  code?: string;
  status: string;
  isSolo?: boolean;
  currentRound?: number;
  totalRounds: number;
}

export interface GameState {
  room: RoomInfo;
  round?: RoundInfo;
  players: Player[];
  images: GameImage[];
  myPrompt?: string;
  myVote?: string;
}

export interface BasePhaseProps {
  roomId: string;
  gameState: GameState;
  timeRemaining: number;
  handleSubmitPrompt?: (prompt: string) => Promise<void>;
  handleSubmitVote?: (imageId: string) => Promise<void>;
  onPhaseComplete?: () => void;
}

export const GAME_CONFIG = {
  PROMPT_PHASE_DURATION: 60,
  GENERATING_PHASE_DURATION: 45,
  VOTING_PHASE_DURATION: 45,
  RESULTS_PHASE_DURATION: 15,
  TIME_WARNING_THRESHOLD: 10,
} as const;

export const WINNER_MESSAGES = [
  "Absolutely unhinged! 🔥",
  "Chef's kiss! 👨‍🍳💋",
  "Pure genius! 🧠✨",
  "Comedy gold! 🏆",
  "Masterpiece! 🎨",
  "Legendary! 🦸‍♂️",
  "Iconic! 💫",
  "Brilliant! 💡",
  "Flawless victory! ⚡",
  "Mind-blowing! 🤯"
] as const;

export const CONFETTI_COLORS = [
  "#FFD700",
  "#FF6B6B",
  "#4ECDC4",
  "#45B7D1",
  "#96CEB4",
  "#FFEAA7"
] as const;
