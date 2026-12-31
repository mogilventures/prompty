import { describe, expect, it } from "vitest";
import { SAMPLE_ARTWORK, tallySampleRound } from "../sampleArtwork";

const INK = "#11121a";
const WHITE = "#ffffff";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("sample round", () => {
  it.each([
    ["Dana", "Correct.", ["Dana"]],
    ["Kev", "A tie. Now nobody's happy.", ["Dana", "Kev"]],
    ["Jess R.", "The raccoons won. They usually do.", ["Dana"]],
    ["Big Tom", "A tie. Now nobody's happy.", ["Dana", "Big Tom"]],
  ])("voting for %s gives %s", (author, verdict, winners) => {
    const voted = SAMPLE_ARTWORK.find(({ authorName }) => authorName === author)!;
    const result = tallySampleRound(voted.id);

    expect(result.verdict).toBe(verdict);
    expect(result.entries.filter((e) => e.isWinner).map((e) => e.authorName)).toEqual(winners);
    expect(result.entries.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1);
  });

  it.each(SAMPLE_ARTWORK.map(({ ground }) => ground))(
    "keeps the hero legible on %s",
    (ground) => {
      expect(contrast(ground, INK)).toBeGreaterThanOrEqual(4.8);
      expect(contrast(ground, WHITE)).toBeGreaterThanOrEqual(3.3);
    }
  );
});
