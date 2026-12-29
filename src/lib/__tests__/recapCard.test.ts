import { describe, it, expect } from "vitest";
import {
  RECAP_CARD_DIMENSIONS,
  RECAP_CARD_SIZE,
  buildRecapWatermarkLine,
  formatDisplayNameWithBotTag,
  formatGameOverCardFilename,
  formatWinnerCardFilename,
  getRecapCardConfig,
  wrapTextLines,
} from "../recapCard";

describe("Recap Card 1:1 & 9:16 Config and Helpers", () => {
  it("defines exact 1080x1080 (1:1) and 1080x1920 (9:16) card specs", () => {
    expect(RECAP_CARD_SIZE).toBe(1080);

    const square = getRecapCardConfig("square");
    expect(square).toEqual(RECAP_CARD_DIMENSIONS.square);
    expect(square.width).toBe(1080);
    expect(square.height).toBe(1080);
    expect(square.aspectRatio).toBe("1:1");
    expect(square.fileTag).toBe("1x1");
    expect(square.maxPodiumEntries).toBe(3);

    const story = getRecapCardConfig("story");
    expect(story).toEqual(RECAP_CARD_DIMENSIONS.story);
    expect(story.width).toBe(1080);
    expect(story.height).toBe(1920);
    expect(story.aspectRatio).toBe("9:16");
    expect(story.fileTag).toBe("9x16");
    expect(story.artSize).toBeGreaterThan(square.artSize);
    expect(story.maxPodiumEntries).toBe(3);
  });

  it("formats sanitized filenames for 1:1 and 9:16 game-over recap cards", () => {
    expect(formatGameOverCardFilename("ABC123", "square")).toBe(
      "prompty-abc123-recap-1x1.png"
    );
    expect(formatGameOverCardFilename("  xy-99! ", "story")).toBe(
      "prompty-xy99-recap-9x16.png"
    );
    expect(formatGameOverCardFilename("   ", "story")).toBe(
      "prompty-match-recap-9x16.png"
    );
    expect(formatWinnerCardFilename(2)).toBe("prompty-round-2-winner.png");
    expect(formatWinnerCardFilename(0)).toBe("prompty-round-1-winner.png");
  });

  it("builds app.prompty.games/recap watermark lines cleanly", () => {
    expect(buildRecapWatermarkLine("recap_ab12cd")).toBe(
      "app.prompty.games/recap/recap_ab12cd"
    );
    expect(buildRecapWatermarkLine("  ")).toBe("app.prompty.games");
    expect(buildRecapWatermarkLine(undefined)).toBe("app.prompty.games");
    expect(
      buildRecapWatermarkLine("k17party9", "https://app.prompty.games/")
    ).toBe("app.prompty.games/recap/k17party9");
  });

  it("preserves [BOT] intact when truncating long bot names on narrow 9:16 cards", () => {
    const fixedCharWidth = (candidate: string) => candidate.length * 14;

    const narrowSlot = formatDisplayNameWithBotTag(
      "Corporate Chad",
      true,
      fixedCharWidth,
      238
    );
    expect(narrowSlot.endsWith(" [BOT]")).toBe(true);
    expect(narrowSlot).not.toContain("[BO…");
    expect(fixedCharWidth(narrowSlot)).toBeLessThanOrEqual(238);

    const wideSlot = formatDisplayNameWithBotTag(
      "Corporate Chad",
      true,
      fixedCharWidth,
      400
    );
    expect(wideSlot).toBe("Corporate Chad [BOT]");

    const humanNarrow = formatDisplayNameWithBotTag(
      "SuperLongPlayerName",
      false,
      fixedCharWidth,
      140
    );
    expect(humanNarrow.endsWith("…")).toBe(true);
    expect(humanNarrow).not.toContain("[BOT]");
  });

  it("wraps lines greedily and truncates overflow with an ellipsis", () => {
    const fixedCharWidth = (candidate: string) => candidate.length * 10;

    const wrapped = wrapTextLines(
      "An emotional support raccoon wearing a tiny tuxedo",
      fixedCharWidth,
      180,
      2
    );
    expect(wrapped).toHaveLength(2);
    expect(wrapped[1].endsWith("…")).toBe(true);
    for (const line of wrapped) {
      expect(fixedCharWidth(line)).toBeLessThanOrEqual(180);
    }

    expect(wrapTextLines("   ", fixedCharWidth, 180, 2)).toEqual([]);
  });
});
