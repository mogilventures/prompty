import { describe, expect, it } from "vitest";
import { getRevealSlotMs } from "../revealTiming";

describe("getRevealSlotMs", () => {
  it.each([
    [4, 45_000, 2800],
    [12, 45_000, 2500],
    [8, 20_000, 0],
    [0, 45_000, 0],
    [3, -1000, 0],
  ])("gives %i images with %i ms left a %i ms slot", (count, msLeft, slotMs) => {
    expect(getRevealSlotMs(count, msLeft)).toBe(slotMs);
  });
});
