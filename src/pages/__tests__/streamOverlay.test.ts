import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import StreamOverlay from "../StreamOverlay";

const display = vi.hoisted(() => ({ state: null as unknown }));

vi.mock("@/hooks/useDisplayRoom", () => ({
  useDisplayRoom: () => ({ state: display.state, secondsLeft: 0 }),
}));

function renderTie(winners: number) {
  display.state = {
    code: "ABC123",
    status: "playing",
    joinPath: "/join/ABC123",
    players: [],
    round: {
      status: "results",
      question: "Worst pet for an astronaut",
      images: Array.from({ length: winners }, (_, i) => ({
        _id: `image${i}`,
        imageUrl: `https://example.com/${i}.webp`,
        promptText: `answer ${i}`,
        authorName: `Winner${i}`,
        voteCount: 1,
        isWinner: true,
      })),
      roastLines: [{ kind: "winner", line: "Everyone wins." }],
    },
  };
  vi.stubGlobal("window", {
    location: { host: "prompty.test" },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  return renderToStaticMarkup(
    createElement(
      HelmetProvider,
      null,
      createElement(MemoryRouter, null, createElement(StreamOverlay))
    )
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("stream overlay ties", () => {
  it("caps an 8-way tie at four cards plus a remainder badge", () => {
    const html = renderTie(8);
    expect(html.match(/data-testid="overlay-winner"/g)).toHaveLength(4);
    expect(html).toContain("+4 more winners");
    expect(html).toContain("Everyone wins.");
  });

  it("shows every card with no badge up to four winners", () => {
    const html = renderTie(4);
    expect(html.match(/data-testid="overlay-winner"/g)).toHaveLength(4);
    expect(html).not.toContain("more winners");
  });
});
