export type InviteSource = "qr" | "invite" | "share" | "recap";

export function buildInviteUrl(
  origin: string,
  roomCode: string,
  from: InviteSource,
): string {
  return `${origin}/join/${encodeURIComponent(roomCode)}?from=${from}`;
}
