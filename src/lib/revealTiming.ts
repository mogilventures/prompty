const REVEAL_SLOT_MS = 2800;
const MIN_REVEAL_SLOT_MS = 1200;
const RESERVED_VOTING_MS = 15000;

export function getRevealSlotMs(imageCount: number, msLeft: number): number {
  if (imageCount === 0) return 0;
  const slotMs = Math.min(REVEAL_SLOT_MS, (msLeft - RESERVED_VOTING_MS) / imageCount);
  return slotMs >= MIN_REVEAL_SLOT_MS ? slotMs : 0;
}
