import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { Bot, CheckCircle, Clock, Users } from "lucide-react";
import { ProgressTimer } from "@/components/game/ProgressTimer";
import { Id } from "../../../convex/_generated/dataModel";

interface Player {
  _id: Id<"players">;
  displayName: string;
  score: number;
  hasSubmitted?: boolean;
  hasVoted?: boolean;
  isBot?: boolean;
  botPersona?: string;
}

interface Props {
  players: Player[];
  currentPhase: string;
  timeRemaining: number;
  generationProgress?: {
    expected: number;
    completed: number;
  };
}

const PlayerSidebar: React.FC<Props> = ({ players, currentPhase, timeRemaining, generationProgress }) => {
  const getPhaseDescription = (phase: string) => {
    switch (phase) {
      case "prompt":
      case "prompting":
        return "Submitting prompts";
      case "generating":
        return "Generating images";
      case "voting":
        return "Voting on images";
      case "results":
        return "Viewing results";
      default:
        return "Game in progress";
    }
  };

  const getPlayerStatus = (player: Player) => {
    switch (currentPhase) {
      case "prompt":
      case "prompting":
        return player.hasSubmitted ? (
          <CheckCircle className="h-4 w-4 text-success" />
        ) : (
          <Clock className="h-4 w-4 text-muted-foreground" />
        );
      case "voting":
        return player.hasVoted ? (
          <CheckCircle className="h-4 w-4 text-success" />
        ) : (
          <Clock className="h-4 w-4 text-muted-foreground" />
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      {/* Timer Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock className="h-4 w-4" />
            {currentPhase === "generating" ? "Generation Progress" : "Time Remaining"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {currentPhase === "generating" && generationProgress ? (
            <ProgressTimer
              expectedCount={generationProgress.expected}
              completedCount={generationProgress.completed}
              maxTimeSeconds={30}
              timeRemaining={timeRemaining}
            />
          ) : (
            <div className="text-center">
              <div className={`text-2xl font-mono font-bold ${
                timeRemaining <= 10 ? "text-destructive animate-pulse" : "text-primary"
              }`}>
                {Math.floor(timeRemaining / 60)}:{(timeRemaining % 60).toString().padStart(2, "0")}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {getPhaseDescription(currentPhase)}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Players Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Players ({players.length})
          </CardTitle>
          <CardDescription>
            Scores and status
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {[...players]
              .sort((a, b) => b.score - a.score)
              .map((player, index) => (
                <li key={player._id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-7 w-7 shrink-0 rounded-full bg-primary/15 border border-foreground flex items-center justify-center text-xs font-medium">
                      {player.isBot ? (
                        <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      ) : (
                        player.displayName.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium truncate">
                          {player.displayName}
                        </span>
                        {player.isBot && (
                          <Badge
                            variant="outline"
                            className="rounded-none text-[10px] px-1 py-0 font-mono uppercase shrink-0 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            BOT
                          </Badge>
                        )}
                      </div>
                      {index === 0 && players.length > 1 && player.score > 0 && (
                        <span className="text-xs text-primary">Leading</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {getPlayerStatus(player)}
                    <span className="text-sm font-bold tabular-nums">{player.score}</span>
                  </div>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
};

export default PlayerSidebar;
