import React, { useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Trophy,
  Crown,
  Medal,
  Download,
  RotateCcw,
  Users,
  Clock,
  ImageIcon,
  Copy,
  Check,
  Share2,
  Home,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/8bit/button";
import { Card } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { HostBillingPanel } from "@/components/billing/HostBillingPanel";
import { useTrackEvent, useTrackOnce } from "@/hooks/useAnalytics";
import { useAuth } from "@/hooks/useAuth";
import { useCheckoutSuccessToast } from "@/hooks/useCheckoutSuccessToast";
import { useHostIntent } from "@/hooks/useHostIntent";
import { buildInviteUrl } from "@/lib/inviteUrl";

export interface GameSummaryPlayer {
  _id: string;
  userId: string;
  displayName: string;
  score: number;
  isHost: boolean;
  rank: number;
}

export interface RoundWinnerImage {
  imageId: string;
  imageUrl: string;
  promptText: string;
  authorName: string;
  voteCount: number;
  roundNumber: number;
}

export interface RoundHighlight {
  roundNumber: number;
  question: string;
  winners: RoundWinnerImage[];
}

export interface GameSummaryData {
  roomId: string;
  roomName: string;
  roomCode: string;
  status: string;
  isHost: boolean;
  startedAt?: number;
  finishedAt?: number;
  totalRounds: number;
  roundsPlayed: number;
  players: GameSummaryPlayer[];
  roundHighlights: RoundHighlight[];
  totalImagesGenerated: number;
}

export interface GameOverPhaseProps {
  roomId: string;
  summary: GameSummaryData | null | undefined;
  onPlayAgain: () => Promise<boolean>;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function formatMatchDuration(startedAt?: number, finishedAt?: number): string {
  if (!startedAt || !finishedAt || finishedAt < startedAt) {
    return "—";
  }
  const totalSeconds = Math.max(1, Math.round((finishedAt - startedAt) / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

function formatOrdinal(rank: number): string {
  if (rank === 1) return "1st";
  if (rank === 2) return "2nd";
  if (rank === 3) return "3rd";
  return `${rank}th`;
}

function buildShareableRecap(summary: GameSummaryData, origin: string): string {
  const winners = summary.players.filter((p) => p.rank === 1 && p.score > 0);
  const winnerLine =
    winners.length === 1
      ? `Champion: ${winners[0].displayName} (${winners[0].score} pts)`
      : winners.length > 1
        ? `Co-Champions: ${winners.map((w) => w.displayName).join(" & ")} (${winners[0].score} pts)`
        : "Match complete!";

  const standings = summary.players
    .slice(0, 5)
    .map((p) => `${formatOrdinal(p.rank)} ${p.displayName} — ${p.score} pts`)
    .join("\n");

  const highlightLines = summary.roundHighlights
    .flatMap((round) =>
      round.winners.map(
        (w) => `R${round.roundNumber}: "${w.promptText}" by ${w.authorName} (${w.voteCount} ${w.voteCount === 1 ? "vote" : "votes"})`
      )
    )
    .slice(0, 5);

  const lines = [
    `Prompty — ${summary.roomName}`,
    winnerLine,
    "",
    standings,
  ];

  if (highlightLines.length > 0) {
    lines.push("", "Winning Prompts:", ...highlightLines);
  }

  lines.push(
    "",
    `Join for a rematch (Code: ${summary.roomCode}): ${buildInviteUrl(origin, summary.roomCode, "recap")}`
  );

  return lines.join("\n");
}

function CopyStatusIcon({ copied, reduceMotion }: { copied: boolean; reduceMotion: boolean }) {
  if (reduceMotion) {
    return copied ? (
      <Check className="h-4 w-4 text-success" aria-hidden="true" />
    ) : (
      <Copy className="h-4 w-4" aria-hidden="true" />
    );
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {copied ? (
        <motion.span
          key="check"
          initial={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          transition={{ type: "spring", duration: 0.3, bounce: 0 }}
          className="inline-flex"
        >
          <Check className="h-4 w-4 text-success" aria-hidden="true" />
        </motion.span>
      ) : (
        <motion.span
          key="copy"
          initial={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          transition={{ type: "spring", duration: 0.3, bounce: 0 }}
          className="inline-flex"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

const GameOverPhase: React.FC<GameOverPhaseProps> = ({
  summary,
  onPlayAgain,
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const trackEvent = useTrackEvent();
  const handleHostIntent = useHostIntent("game_over");
  const reduceMotion = useReducedMotion() ?? false;
  const isGuest = user?.isAnonymous === true;
  const [copiedRecap, setCopiedRecap] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [downloadingImageId, setDownloadingImageId] = useState<string | null>(null);

  useCheckoutSuccessToast();
  useTrackOnce("recap_viewed", {
    enabled: Boolean(summary),
    roomId: summary?.roomId,
    dedupeKey: String(summary?.startedAt ?? ""),
  });

  const allWinningImages = useMemo(() => {
    if (!summary) return [];
    return summary.roundHighlights.flatMap((round) =>
      round.winners.map((winner) => ({
        ...winner,
        question: round.question,
      }))
    );
  }, [summary]);

  if (summary === undefined) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto" data-testid="game-over-loading">
        <Card className="p-8 space-y-4">
          <Skeleton className="h-10 w-64 mx-auto" />
          <Skeleton className="h-6 w-48 mx-auto" />
          <div className="grid grid-cols-3 gap-4 pt-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-40" />
            <Skeleton className="h-28" />
          </div>
        </Card>
        <Card className="p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Skeleton className="aspect-square" />
            <Skeleton className="aspect-square" />
            <Skeleton className="aspect-square" />
          </div>
        </Card>
      </div>
    );
  }

  if (summary === null) {
    return (
      <Card className="max-w-md mx-auto p-8 text-center space-y-4">
        <h2 className="font-display text-2xl">Match Not Found</h2>
        <p className="text-sm text-muted-foreground">
          This game summary is no longer available.
        </p>
        <Button onClick={() => navigate("/app/dashboard")} className="w-full">
          <Home className="h-4 w-4 mr-2" />
          Back to Dashboard
        </Button>
      </Card>
    );
  }

  const topWinners = summary.players.filter((p) => p.rank === 1 && p.score > 0);
  const podiumPlayers = summary.players.slice(0, 3);
  const matchDuration = formatMatchDuration(summary.startedAt, summary.finishedAt);

  const headline =
    topWinners.length === 1
      ? `${topWinners[0].displayName} Wins!`
      : topWinners.length > 1
        ? `Tie: ${topWinners.map((w) => w.displayName).join(" & ")}`
        : "Match Complete!";

  const subheadline =
    topWinners.length === 1
      ? `Finished on top with ${topWinners[0].score} pts`
      : topWinners.length > 1
        ? `Tied for 1st place with ${topWinners[0].score} pts each`
        : "Thanks for playing — ready for a rematch?";

  const enterProps = (delay = 0) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12, scale: 0.98 },
          animate: { opacity: 1, y: 0, scale: 1 },
          transition: { duration: 0.28, delay, ease: EASE_OUT },
        };

  const handleCopyRecap = async () => {
    const recap = buildShareableRecap(summary, window.location.origin);
    try {
      await navigator.clipboard.writeText(recap);
      trackEvent("invite_shared", {
        roomId: summary.roomId,
        props: { channel: "recap" },
      });
      setCopiedRecap(true);
      toast.success("Match recap copied to clipboard!");
      setTimeout(() => setCopiedRecap(false), 2000);
    } catch {
      toast.error("Could not copy recap to clipboard");
    }
  };

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(summary.roomCode);
      setCopiedCode(true);
      toast.success("Room code copied!");
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Could not copy room code");
    }
  };

  const handlePlayAgainClick = async () => {
    if (isRestarting) return;
    setIsRestarting(true);
    const ok = await onPlayAgain();
    if (!ok) {
      setIsRestarting(false);
    }
  };

  const handleDownloadImage = async (winner: RoundWinnerImage) => {
    setDownloadingImageId(winner.imageId);
    try {
      const response = await fetch(winner.imageUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `prompty-${summary.roomCode.toLowerCase()}-round-${winner.roundNumber}.webp`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(objectUrl);
      toast.success(`Downloaded Round ${winner.roundNumber} winner`);
    } catch {
      window.open(winner.imageUrl, "_blank", "noopener,noreferrer");
      toast.info("Opened image in a new tab to save");
    } finally {
      setDownloadingImageId(null);
    }
  };

  const podiumSlots = [
    podiumPlayers[1]
      ? {
          player: podiumPlayers[1],
          orderClass: "order-2 sm:order-1",
          heightClass: "sm:min-h-[116px]",
          accentClass: "border-border bg-secondary/70",
          icon: Medal,
        }
      : null,
    podiumPlayers[0]
      ? {
          player: podiumPlayers[0],
          orderClass: "order-1 sm:order-2",
          heightClass: "sm:min-h-[144px]",
          accentClass: "border-primary bg-primary/10",
          icon: Trophy,
        }
      : null,
    podiumPlayers[2]
      ? {
          player: podiumPlayers[2],
          orderClass: "order-3",
          heightClass: "sm:min-h-[96px]",
          accentClass: "border-border bg-muted/50",
          icon: Medal,
        }
      : null,
  ].filter((slot): slot is NonNullable<typeof slot> => slot !== null);

  return (
    <div className="space-y-6 max-w-5xl mx-auto" data-testid="game-over-phase">
      <motion.div {...enterProps(0)}>
        <Card className="p-6 md:p-8 text-center bg-gradient-to-b from-primary/10 via-background to-background border-primary/60">
          <div className="inline-flex items-center gap-2 px-3 py-1 mb-4 border border-primary/40 bg-primary/10 text-xs font-mono uppercase tracking-wider text-foreground">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Game Over • {summary.roomName}
          </div>

          <h1 className="text-3xl md:text-5xl font-display tracking-wide flex items-center justify-center gap-3 flex-wrap">
            {topWinners.length > 0 && (
              <Crown className="h-8 w-8 md:h-10 md:w-10 text-primary shrink-0" aria-hidden="true" />
            )}
            <span>{headline}</span>
          </h1>

          <p className="mt-2 text-base md:text-lg text-muted-foreground">
            {subheadline}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {summary.isHost ? (
              <Button
                variant="neon"
                size="lg"
                onClick={handlePlayAgainClick}
                disabled={isRestarting}
                className="min-w-[170px] active:scale-[0.96]"
                data-testid="play-again-button"
              >
                {isRestarting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                {isRestarting ? "Resetting Room..." : "Play Again"}
              </Button>
            ) : (
              <div
                className="inline-flex items-center gap-2 px-4 py-2.5 border-2 border-border bg-secondary/50 text-sm text-muted-foreground"
                role="status"
              >
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                <span>Waiting for host to start a rematch</span>
              </div>
            )}

            <Button
              variant="outline"
              size="lg"
              onClick={handleCopyRecap}
              className="h-auto min-h-11 py-2 text-sm active:scale-[0.96] sm:text-base"
              data-testid="copy-recap-button"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {copiedRecap ? "Recap Copied!" : "Copy Shareable Recap"}
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={
                isGuest ? handleHostIntent : () => navigate("/app/dashboard")
              }
              className="h-auto min-h-11 py-2 text-sm active:scale-[0.96] sm:text-base"
              data-testid={isGuest ? "guest-host-cta" : undefined}
            >
              {isGuest ? (
                <Play className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Home className="h-4 w-4" aria-hidden="true" />
              )}
              {isGuest ? "Host your own room" : "Dashboard"}
            </Button>
          </div>

          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <span>Room Code:</span>
            <button
              type="button"
              onClick={handleCopyRoomCode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-border bg-muted/60 font-mono text-sm font-semibold text-foreground hover:border-primary/60 transition-colors duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={`Copy room code ${summary.roomCode}`}
            >
              <span>{summary.roomCode}</span>
              <CopyStatusIcon copied={copiedCode} reduceMotion={reduceMotion} />
            </button>
          </div>
        </Card>
      </motion.div>

      {summary.players.length > 0 && (
        <motion.div {...enterProps(0.06)} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="p-6 lg:col-span-7 flex flex-col justify-between">
            <h2 className="text-lg font-display mb-5 text-center flex items-center justify-center gap-2">
              <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
              Final Podium
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              {podiumSlots.map(({ player, orderClass, heightClass, accentClass, icon: Icon }) => (
                <div
                  key={player._id}
                  className={`flex flex-col items-center justify-between p-4 border-2 text-center ${orderClass} ${heightClass} ${accentClass}`}
                >
                  <div className="flex flex-col items-center gap-1.5">
                    <div
                      className={`h-10 w-10 rounded-full flex items-center justify-center border-2 ${
                        player.rank === 1
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-foreground border-border"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="font-mono text-xs font-semibold uppercase text-muted-foreground tabular-nums">
                      {formatOrdinal(player.rank)}
                    </span>
                  </div>

                  <div className="mt-3 w-full">
                    <p className="font-semibold truncate" title={player.displayName}>
                      {player.displayName}
                    </p>
                    <p className="text-lg font-display font-bold text-primary tabular-nums">
                      {player.score} pts
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6 lg:col-span-5">
            <h2 className="text-lg font-display mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" aria-hidden="true" />
              Final Scoreboard
            </h2>
            <ul className="space-y-2" data-testid="final-scoreboard">
              {summary.players.map((player) => (
                <li
                  key={player._id}
                  className={`flex items-center justify-between px-3.5 py-2.5 border-2 ${
                    player.rank === 1 && player.score > 0
                      ? "border-primary bg-primary/10"
                      : "border-border bg-muted/30"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 shrink-0 flex items-center justify-center text-xs font-mono font-bold tabular-nums ${
                        player.rank === 1 && player.score > 0
                          ? "bg-primary text-primary-foreground"
                          : "bg-foreground text-background"
                      }`}
                    >
                      #{player.rank}
                    </span>
                    <span className="font-medium truncate">{player.displayName}</span>
                    {player.isHost && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        Host
                      </Badge>
                    )}
                  </div>
                  <span className="font-bold font-mono tabular-nums shrink-0 ml-2">
                    {player.score} pts
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      )}

      {summary.isHost && (
        <motion.div {...enterProps(0.09)}>
          <HostBillingPanel
            surface="game_over"
            returnPath={`/play/${summary.roomId}`}
            roomId={summary.roomId}
            defaultOpen
          />
        </motion.div>
      )}

      <motion.div {...enterProps(0.12)}>
        <Card className="p-6">
          <h2 className="text-lg font-display mb-4 text-center">Match Stats</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <Trophy className="h-5 w-5 mx-auto text-primary" aria-hidden="true" />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.roundsPlayed}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.roundsPlayed === 1 ? "Round Played" : "Rounds Played"}
              </p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <ImageIcon className="h-5 w-5 mx-auto text-primary" aria-hidden="true" />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.totalImagesGenerated}
              </p>
              <p className="text-xs text-muted-foreground">Images Created</p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <Users className="h-5 w-5 mx-auto text-primary" aria-hidden="true" />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.players.length}
              </p>
              <p className="text-xs text-muted-foreground">Players</p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <Clock className="h-5 w-5 mx-auto text-primary" aria-hidden="true" />
              <p className="text-2xl font-display font-bold tabular-nums">
                {matchDuration}
              </p>
              <p className="text-xs text-muted-foreground">Match Duration</p>
            </div>
          </div>
        </Card>
      </motion.div>

      <motion.div {...enterProps(0.18)}>
        <Card className="p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="text-lg font-display flex items-center gap-2">
              <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
              Winning Images Gallery
            </h2>
            {allWinningImages.length > 0 && (
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {allWinningImages.length}{" "}
                {allWinningImages.length === 1 ? "highlight" : "highlights"}
              </span>
            )}
          </div>

          {allWinningImages.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-border">
              <ImageIcon
                className="h-8 w-8 mx-auto mb-2 text-muted-foreground/60"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                No winning images were recorded for this match.
              </p>
            </div>
          ) : (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              data-testid="winning-images-gallery"
            >
              {allWinningImages.map((winner) => {
                const isDownloading = downloadingImageId === winner.imageId;
                return (
                  <article
                    key={`${winner.roundNumber}-${winner.imageId}`}
                    className="flex flex-col border-2 border-border bg-card overflow-hidden"
                  >
                    <div className="relative aspect-square bg-muted overflow-hidden">
                      <img
                        src={winner.imageUrl}
                        alt={`Round ${winner.roundNumber} winning image: ${winner.promptText}`}
                        loading="lazy"
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 bg-background/90 border border-foreground text-xs font-mono font-semibold tabular-nums">
                        Round {winner.roundNumber}
                      </div>
                      <div className="absolute top-2 right-2 px-2 py-0.5 bg-primary text-primary-foreground text-xs font-mono font-bold tabular-nums">
                        {winner.voteCount} {winner.voteCount === 1 ? "vote" : "votes"}
                      </div>
                    </div>

                    <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {winner.question}
                        </p>
                        <p className="text-sm font-medium leading-snug">
                          “{winner.promptText}”
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                        <span className="text-xs font-medium text-primary truncate">
                          by {winner.authorName}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadImage(winner)}
                          disabled={isDownloading}
                          aria-label={`Download Round ${winner.roundNumber} winning image`}
                          className="h-8 px-2.5 text-xs active:scale-[0.96]"
                        >
                          {isDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Save
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      </motion.div>
    </div>
  );
};

export default GameOverPhase;
