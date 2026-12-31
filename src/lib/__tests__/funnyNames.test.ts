import { describe, expect, it } from "vitest";
import {
  FUNNY_ADJECTIVES,
  FUNNY_ANIMALS,
  generateFunnyName,
} from "../funnyNames";

describe("funnyNames", () => {
  it("generates two-word nicknames within Prompty nickname limits", () => {
    for (let i = 0; i < 100; i++) {
      const name = generateFunnyName();
      expect(name.length).toBeGreaterThanOrEqual(2);
      expect(name.length).toBeLessThanOrEqual(24);
      const parts = name.split(" ");
      expect(parts).toHaveLength(2);
      expect(FUNNY_ADJECTIVES).toContain(parts[0]);
      expect(FUNNY_ANIMALS).toContain(parts[1]);
    }
  });

  it("ensures every adjective and animal combination stays within 24 characters", () => {
    for (const adj of FUNNY_ADJECTIVES) {
      for (const animal of FUNNY_ANIMALS) {
        const combined = `${adj} ${animal}`;
        expect(combined.length).toBeLessThanOrEqual(24);
      }
    }
  });

  it("avoids repeating the excluded nickname when shuffling", () => {
    const fixedZero = () => 0;
    const first = generateFunnyName(undefined, fixedZero);
    const second = generateFunnyName(first, fixedZero);
    expect(second).not.toBe(first);
    expect(second.length).toBeGreaterThanOrEqual(2);
    expect(second.length).toBeLessThanOrEqual(24);
  });

  it("matches case-insensitively on exclude", () => {
    const fixedZero = () => 0;
    const first = generateFunnyName(undefined, fixedZero);
    const second = generateFunnyName(`  ${first.toUpperCase()}  `, fixedZero);
    expect(second.toLowerCase()).not.toBe(first.toLowerCase());
  });
});
