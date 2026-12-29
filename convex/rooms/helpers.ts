import { ConvexError } from "convex/values";
import {
  GAME_CONFIG,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
} from "../lib/constants";

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

function isIntegerBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function assertValidRoomLimits(settings: {
  maxPlayers?: number;
  roundsPerGame?: number;
  timePerRound?: number;
}): void {
  const { maxPlayers, roundsPerGame, timePerRound } = settings;
  const { MIN_PLAYERS, MAX_PLAYERS, MIN_ROUNDS_PER_GAME, MAX_ROUNDS_PER_GAME } =
    GAME_CONFIG;

  if (
    maxPlayers !== undefined &&
    !isIntegerBetween(maxPlayers, MIN_PLAYERS, MAX_PLAYERS)
  ) {
    throw new ConvexError(
      `Max players must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}`
    );
  }
  if (
    roundsPerGame !== undefined &&
    !isIntegerBetween(roundsPerGame, MIN_ROUNDS_PER_GAME, MAX_ROUNDS_PER_GAME)
  ) {
    throw new ConvexError(
      `Rounds must be between ${MIN_ROUNDS_PER_GAME} and ${MAX_ROUNDS_PER_GAME}`
    );
  }
  if (timePerRound !== undefined && !(timePerRound >= 30 && timePerRound <= 300)) {
    throw new ConvexError("Time per round must be between 30 and 300 seconds");
  }
}

export function createDisplayToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
