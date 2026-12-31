import { describe, expect, it } from "vitest";
import { getSuperlatives } from "../superlatives";

function player(name: string, rank: number, score: number, id = name) {
  return { _id: id, displayName: name, rank, score };
}

function win(authorName: string, voteCount: number, promptText = "a goose") {
  return { winners: [{ authorName, voteCount, promptText }] };
}

const titles = (awards: ReturnType<typeof getSuperlatives>) =>
  Object.fromEntries(awards.map(({ playerId, title }) => [playerId, title]));

describe("getSuperlatives", () => {
  it("gives each leader award to a different player who earned it", () => {
    const awards = getSuperlatives(
      [player("Ana", 1, 300), player("Bo", 2, 200), player("Cy", 3, 100)],
      [win("Ana", 5), win("Bo", 2), win("Bo", 3), win("Cy", 1, "x".repeat(150))]
    );
    expect(titles(awards)).toEqual({
      Ana: "Most Unhinged",
      Bo: "Crowd Favorite",
      Cy: "Bravest Prompt",
    });
    expect(awards[0].reason).toBe("5 votes for a single masterpiece");
    expect(awards[2].reason).toBe("Longest winning prompt at 150 characters");
  });

  it("never hands a leader award to someone who did not lead", () => {
    const awards = getSuperlatives(
      [player("Ana", 1, 300), player("Bo", 2, 20), player("Cy", 3, 0)],
      [win("Ana", 5, "x".repeat(90)), win("Ana", 4)]
    );
    expect(titles(awards)).toEqual({
      Ana: "Most Unhinged",
      Bo: "Podium Legend",
      Cy: "Chaotic Neutral",
    });
  });

  it("does not credit a win when two players share the name", () => {
    const awards = getSuperlatives(
      [player("Guest", 1, 110, "g1"), player("Guest", 2, 10, "g2")],
      [win("Guest", 2)]
    );
    expect(titles(awards)).toEqual({ g1: "Podium Legend", g2: "Podium Legend" });
  });

  it("gives all twelve players an award even when nobody voted", () => {
    const players = Array.from({ length: 12 }, (_, index) => player(`P${index}`, 1, 0));
    const awards = getSuperlatives(players, [{ winners: [] }]);
    expect(awards).toHaveLength(12);
    expect(awards.every(({ title, reason }) => title && reason)).toBe(true);
  });
});
