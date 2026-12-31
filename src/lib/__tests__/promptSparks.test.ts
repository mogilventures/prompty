import { describe, expect, it } from "vitest";
import { getPromptSparks } from "../promptSparks";
import { questionCardData } from "../../../convex/admin";

describe("getPromptSparks", () => {
  it.each([
    ["Show what happens when", "the karaoke machine becomes self-aware"],
    ["Draw someone trying to", "parallel park a parade float"],
    ["A vintage travel poster advertising a vacation to", "a raccoon in a tiny tuxedo"],
    ["Draw a superhero who", "runs entirely on gravy"],
    ["A tightrope walker crossing a skyscraper gap while", "juggling flaming burritos"],
    ["Illustrate the worst possible", "karaoke duet with a lobster"],
    ["A magical umbrella that summons", "a raccoon in a tiny tuxedo"],
    ["A fantasy tavern where everyone is", "juggling flaming burritos"],
    ["A cozy treehouse cafe run by", "a raccoon in a tiny tuxedo"],
  ])("completes %j", (stem, spark) => {
    expect(getPromptSparks(stem, 0)[0]).toBe(spark);
  });

  it("offers three distinct sparks for every curated card and changes them per page", () => {
    for (const { text } of questionCardData) {
      const sparks = getPromptSparks(text, 0);
      expect(new Set(sparks).size).toBe(3);
      expect(getPromptSparks(text, 1)).not.toEqual(sparks);
    }
  });
});
