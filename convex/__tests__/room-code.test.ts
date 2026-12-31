import { expect, test } from "vitest";
import { generateRoomCode } from "../rooms/helpers";

test("room codes avoid characters that look alike", () => {
  for (let i = 0; i < 500; i++) {
    expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  }
});
