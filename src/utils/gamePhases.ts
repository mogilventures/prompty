import React, { lazy, ComponentType } from "react";
import { LoadingSpinner } from "../components/ui/loading";
import type { BasePhaseProps } from "../features/game/types";
import type { GameOverPhaseProps } from "../features/game/phases/GameOverPhase";

function createGamePhase<T extends ComponentType<BasePhaseProps>>(
  importFunction: () => Promise<{ default: T }>,
  phaseName: string
) {
  const LazyPhase = lazy(importFunction);
  
  return (props: BasePhaseProps) => (
    React.createElement(
      React.Suspense,
      {
        fallback: React.createElement(
          'div',
          { className: "flex flex-col items-center justify-center min-h-[400px]" },
          React.createElement(LoadingSpinner, { size: "lg" }),
          React.createElement(
            'p',
            { className: "mt-4 text-sm text-muted-foreground" },
            `Loading ${phaseName}...`
          )
        )
      },
      React.createElement(LazyPhase, props)
    )
  );
}

export const PromptPhase = createGamePhase(
  () => import("../features/game/phases/PromptPhase"),
  "Prompt Phase"
);

export const GeneratingPhase = createGamePhase(
  () => import("../features/game/phases/GeneratingPhase"),
  "Generating Images"
);

export const VotingPhase = createGamePhase(
  () => import("../features/game/phases/VotingPhase"),
  "Voting Phase"
);

export const ResultsPhase = createGamePhase(
  () => import("../features/game/phases/ResultsPhase"),
  "Results Phase"
);

export const WaitingPhase = createGamePhase(
  () => import("../features/game/phases/WaitingPhase"),
  "Waiting for Players"
);

const LazyGameOverPhase = lazy(
  () => import("../features/game/phases/GameOverPhase")
);

export const GameOverPhase = (props: GameOverPhaseProps) =>
  React.createElement(
    React.Suspense,
    {
      fallback: React.createElement(
        "div",
        { className: "flex flex-col items-center justify-center min-h-[400px]" },
        React.createElement(LoadingSpinner, { size: "lg" }),
        React.createElement(
          "p",
          { className: "mt-4 text-sm text-muted-foreground" },
          "Loading Game Over..."
        )
      ),
    },
    React.createElement(LazyGameOverPhase, props)
  );
