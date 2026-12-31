import React, { useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Award,
  Check,
  Clock,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Home,
  ImageIcon,
  Link2,
  Loader2,
  Mail,
  Medal,
  Play,
  RotateCcw,
  Share2,
  Smartphone,
  Square,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BotBadge } from "@/components/game/BotBadge";
import { GameImage } from "@/components/game/GameImage";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { HostBillingPanel } from "@/components/billing/HostBillingPanel";
import { useTrackEvent, useTrackOnce } from "@/hooks/useAnalytics";
import { useAuth } from "@/hooks/useAuth";
import { useCheckoutSuccessToast } from "@/hooks/useCheckoutSuccessToast";
import { useHostIntent, useInstantHostRoom } from "@/hooks/useHostIntent";
import { IMAGE_OUTLINE } from "@/lib/imageOutline";
import { buildInviteUrl } from "@/lib/inviteUrl";
import {
  canNativeShareFiles,
  downloadGameOverCard,
  shareGameOverCard,
  type GameOverCardInput,
  type RecapCardAspect,
} from "@/lib/recapCard";
import { formatOrdinal, getSuperlatives, type Superlative } from "@/lib/superlatives";
import { cn } from "@/lib/utils";

export interface GameSummaryPlayer {
  _id: string;
  userId: string;
  displayName: string;
  score: number;
  isHost: boolean;
  isBot?: boolean;
  botPersona?: string;
  rank: number;
}

export interface RoundWinnerImage {
  imageId: string;
  imageUrl: string;
  promptText: string;
  authorName: string;
  authorIsBot?: boolean;
  voteCount: number;
  roundNumber: number;
}

export interface RoundHighlight {
  roundNumber: number;
  question: string;
  winners: RoundWinnerImage[];
}

export interface GameSummaryData {
  recapId?: string;
  roomId: string;
  roomName: string;
  roomCode: string;
  isPrivate?: boolean;
  status: string;
  isHost: boolean;
  isSolo?: boolean;
  isGuestHosted?: boolean;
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

function formatPlayerWithBot(name: string, isBot?: boolean): string {
  return isBot ? `${name} [BOT]` : name;
}

function buildShareableRecap(
  summary: GameSummaryData,
  superlatives: Superlative[],
  origin: string
): string {
  const winners = summary.players.filter((p) => p.rank === 1 && p.score > 0);
  const winnerLine =
    winners.length === 1
      ? `Champion: ${formatPlayerWithBot(winners[0].displayName, winners[0].isBot)} (${winners[0].score} pts)`
      : winners.length > 1
        ? `Co-Champions: ${winners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")} (${winners[0].score} pts)`
        : "Match complete!";

  const standings = summary.players
    .slice(0, 5)
    .map(
      (p) =>
        `${formatOrdinal(p.rank)} ${formatPlayerWithBot(p.displayName, p.isBot)} — ${p.score} pts`
    )
    .join("\n");

  const highlightLines = summary.roundHighlights
    .flatMap((round) =>
      round.winners.map(
        (w) =>
          `R${round.roundNumber}: "${w.promptText}" by ${formatPlayerWithBot(w.authorName, w.authorIsBot)} (${w.voteCount} ${w.voteCount === 1 ? "vote" : "votes"})`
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

  if (superlatives.length > 0) {
    lines.push(
      "",
      "Awards:",
      ...superlatives.map(
        ({ title, displayName, isBot }) => `${title}: ${formatPlayerWithBot(displayName, isBot)}`
      )
    );
  }

  if (summary.recapId) {
    lines.push("", `Full recap: ${origin}/recap/${summary.recapId}`);
  }

  if (!summary.isPrivate) {
    lines.push(
      "",
      `Join for a rematch (Code: ${summary.roomCode}): ${buildInviteUrl(origin, summary.roomCode, "recap")}`
    );
  }

  return lines.join("\n");
}

function CopyStatusIcon({
  copied,
  reduceMotion,
}: {
  copied: boolean;
  reduceMotion: boolean;
}) {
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
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("game_over");
  const reduceMotion = useReducedMotion() ?? false;
  const [copiedCode, setCopiedCode] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [downloadingImageId, setDownloadingImageId] = useState<string | null>(null);
  const [exportingAspect, setExportingAspect] = useState<RecapCardAspect | null>(
    null
  );

  const canShareFiles = canNativeShareFiles();
  const isAnonymousUser = user?.isAnonymous === true;
  const isAnonymousSoloMatch = Boolean(summary?.isSolo && isAnonymousUser);
  const isAnonymousGuestHostedMatch = Boolean(
    !summary?.isSolo && summary?.isHost && isAnonymousUser
  );
  const isAnonymousHostBlockedRematch =
    isAnonymousSoloMatch || isAnonymousGuestHostedMatch;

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

  const superlatives = useMemo(
    () => (summary ? getSuperlatives(summary.players, summary.roundHighlights) : []),
    [summary]
  );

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
        <Button
          onClick={() => navigate(isAnonymousUser ? "/" : "/app/dashboard")}
          className="w-full"
        >
          <Home className="h-4 w-4" />
          {isAnonymousUser ? "Back to Home" : "Back to Dashboard"}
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
        ? `Tie: ${topWinners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")}`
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
    const recap = buildShareableRecap(summary, superlatives, window.location.origin);
    try {
      await navigator.clipboard.writeText(recap);
      trackEvent("invite_shared", {
        roomId: summary.roomId,
        props: { channel: "recap" },
      });
      toast.success("Match recap copied to clipboard!");
    } catch {
      toast.error("Could not copy recap to clipboard");
    }
  };

  const publicRecapId = summary.recapId;

  const cardHeadline =
    topWinners.length === 1
      ? `${formatPlayerWithBot(topWinners[0].displayName, topWinners[0].isBot)} Wins!`
      : topWinners.length > 1
        ? `Tie: ${topWinners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")}`
        : "Match Complete!";

  const handleCopyRecapLink = async () => {
    if (!publicRecapId) return;
    const url = `${window.location.origin}/recap/${publicRecapId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Public recap link copied!");
    } catch {
      toast.error("Could not copy public recap link");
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

  const handleExportHighlightCard = async (aspect: RecapCardAspect) => {
    if (exportingAspect) return;
    const featured = allWinningImages[0];
    const cardInput: GameOverCardInput = {
      recapId: publicRecapId,
      roomName: summary.roomName,
      roomCode: summary.isPrivate ? undefined : summary.roomCode,
      headline: cardHeadline,
      featuredQuestion:
        featured?.question ?? summary.roundHighlights[0]?.question ?? summary.roomName,
      featuredPromptText:
        featured?.promptText ?? "Match complete — jump in for the rematch!",
      featuredAuthorName:
        featured?.authorName ?? topWinners[0]?.displayName ?? "Champion",
      featuredAuthorIsBot:
        featured !== undefined
          ? Boolean(featured.authorIsBot)
          : topWinners.length === 1 && Boolean(topWinners[0].isBot),
      featuredVoteCount: featured?.voteCount ?? 0,
      featuredImageUrl: featured?.imageUrl ?? "",
      podium: summary.players.slice(0, 3).map((p) => ({
        rank: p.rank,
        displayName: p.displayName,
        score: p.score,
        isBot: p.isBot,
      })),
      aspect,
    };

    setExportingAspect(aspect);
    try {
      if (canShareFiles) {
        const result = await shareGameOverCard(cardInput);
        if (result === "shared") {
          toast.success(
            aspect === "story"
              ? "Shared 9:16 Story recap card!"
              : "Shared 1:1 Square recap card!"
          );
        } else if (result === "downloaded") {
          toast.success(
            aspect === "story"
              ? "Downloaded 9:16 Story recap card!"
              : "Downloaded 1:1 Square recap card!"
          );
        }
      } else {
        await downloadGameOverCard(cardInput);
        toast.success(
          aspect === "story"
            ? "Downloaded 9:16 Story recap card!"
            : "Downloaded 1:1 Square recap card!"
        );
      }
    } catch {
      toast.error("Could not export recap card");
    } finally {
      setExportingAspect(null);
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
          heightClass: "sm:min-h-[215px]",
          accentClass: "border-border bg-secondary/70",
          icon: Medal,
        }
      : null,
    podiumPlayers[0]
      ? {
          player: podiumPlayers[0],
          orderClass: "order-1 sm:order-2",
          heightClass: "sm:min-h-[240px]",
          accentClass: "border-highlight bg-highlight/15",
          icon: Trophy,
        }
      : null,
    podiumPlayers[2]
      ? {
          player: podiumPlayers[2],
          orderClass: "order-3",
          heightClass: "sm:min-h-[196px]",
          accentClass: "border-border bg-muted/50",
          icon: Medal,
        }
      : null,
  ].filter((slot): slot is NonNullable<typeof slot> => slot !== null);

  const isBusy = exportingAspect !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-8" data-testid="game-over-phase">
      <motion.div {...enterProps(0)} className="space-y-2 text-center">
        <p className="text-sm font-semibold text-muted-foreground [overflow-wrap:anywhere]">
          {summary.roomName}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {topWinners.length > 0 && (
            <Crown className="h-8 w-8 shrink-0 text-primary md:h-10 md:w-10" aria-hidden="true" />
          )}
          <PhaseHeading className="text-3xl md:text-5xl">{headline}</PhaseHeading>
          {topWinners.length === 1 && topWinners[0].isBot && (
            <span data-testid="winner-bot-badge">
              <BotBadge />
            </span>
          )}
        </div>
        <p className="text-muted-foreground md:text-lg">{subheadline}</p>
      </motion.div>

      <motion.section {...enterProps(0.05)}>
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="text-xl font-display flex items-center gap-2">
              <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
              Winning Images Gallery
            </h2>
            {allWinningImages.length > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {allWinningImages.length}{" "}
                {allWinningImages.length === 1 ? "highlight" : "highlights"}
              </span>
            )}
          </div>

          {allWinningImages.length === 0 ? (
            <div className="rounded-xl py-10 text-center border border-dashed border-border">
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
              className={cn(
                "grid gap-4",
                allWinningImages.length === 1
                  ? "mx-auto max-w-md"
                  : "sm:grid-cols-2 lg:grid-cols-3"
              )}
              data-testid="winning-images-gallery"
            >
              {allWinningImages.map((winner) => {
                const isDownloading = downloadingImageId === winner.imageId;
                return (
                  <article
                    key={`${winner.roundNumber}-${winner.imageId}`}
                    className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-2"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
                      <GameImage
                        src={winner.imageUrl}
                        alt={`Round ${winner.roundNumber} winning image: ${winner.promptText}`}
                        loading="lazy"
                        className={cn("h-full w-full rounded-lg object-cover", IMAGE_OUTLINE)}
                      />
                      <div className="rounded-md absolute top-2 left-2 px-2 py-0.5 bg-background/90 text-xs font-semibold tabular-nums">
                        Round {winner.roundNumber}
                      </div>
                      <div className="rounded-md absolute top-2 right-2 px-2 py-0.5 bg-primary text-primary-foreground text-xs font-bold tabular-nums">
                        {winner.voteCount}{" "}
                        {winner.voteCount === 1 ? "vote" : "votes"}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-3 px-2 pb-1">
                      <JoinedSentence
                        question={winner.question}
                        punchline={winner.promptText}
                        className="text-base"
                      />

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                        <span className="text-xs font-medium text-primary min-w-0 inline-flex items-center gap-1.5">
                          <span className="truncate">by {winner.authorName}</span>
                          {winner.authorIsBot && <BotBadge />}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadImage(winner)}
                          disabled={isDownloading}
                          aria-label={`Download Round ${winner.roundNumber} winning image`}
                          className="shrink-0"
                        >
                          {isDownloading ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Download
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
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
      </motion.section>

      <motion.div {...enterProps(0.1)} className="space-y-4">
        <div className="flex flex-wrap items-center justify-center gap-3">
          {summary.isHost && !isAnonymousHostBlockedRematch ? (
            <Button
              size="lg"
              onClick={handlePlayAgainClick}
              disabled={isRestarting}
              className="min-w-[170px]"
              data-testid="play-again-button"
            >
              {isRestarting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              )}
              {isRestarting ? "Resetting Room..." : "Play Again"}
            </Button>
          ) : !summary.isHost ? (
            <div
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 bg-secondary text-sm text-muted-foreground"
              role="status"
            >
              <Loader2
                className="h-4 w-4 animate-spin text-primary"
                aria-hidden="true"
              />
              <span>Waiting for host to start a rematch</span>
            </div>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="lg" disabled={isBusy} data-testid="share-menu-trigger">
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
                {isBusy ? "Rendering card…" : "Share"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-60">
              <DropdownMenuItem
                className="min-h-11 gap-3"
                onSelect={() => void handleExportHighlightCard("square")}
                data-testid="export-recap-square"
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                {canShareFiles ? "Share square card" : "Save square card"}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-11 gap-3"
                onSelect={() => void handleExportHighlightCard("story")}
                data-testid="export-recap-story"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                {canShareFiles ? "Share story card" : "Save story card"}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-11 gap-3"
                onSelect={() => void handleCopyRecap()}
                data-testid="copy-recap-button"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy recap and awards
              </DropdownMenuItem>
              {publicRecapId && (
                <>
                  <DropdownMenuItem
                    className="min-h-11 gap-3"
                    onSelect={() => void handleCopyRecapLink()}
                    data-testid="copy-public-recap-link"
                  >
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    Copy recap link
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11 gap-3"
                    onSelect={() => navigate(`/recap/${publicRecapId}`)}
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Open recap page
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="outline"
            size="lg"
            onClick={
              isAnonymousUser
                ? isAnonymousHostBlockedRematch
                  ? handleHostIntent
                  : () => void startHostRoom()
                : () => navigate("/app/dashboard")
            }
            disabled={isCreatingRoom}
            className="whitespace-normal"
            data-testid={isAnonymousUser ? "guest-host-cta" : undefined}
          >
            {isCreatingRoom ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : isAnonymousUser ? (
              <Play className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Home className="h-4 w-4" aria-hidden="true" />
            )}
            {isCreatingRoom
              ? "Creating Room..."
              : isAnonymousUser
                ? "Host your own room"
                : "Dashboard"}
          </Button>
        </div>

        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <span>Room Code:</span>
          <button
            type="button"
            onClick={handleCopyRoomCode}
            className="inline-flex items-center gap-1.5 min-h-9 rounded-lg px-2.5 py-1 border border-border bg-muted/60 font-mono text-sm font-semibold text-foreground hover:border-primary/60 transition-[border-color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Copy room code ${summary.roomCode}`}
          >
            <span>{summary.roomCode}</span>
            <CopyStatusIcon copied={copiedCode} reduceMotion={reduceMotion} />
          </button>
        </div>
      </motion.div>

      {superlatives.length > 0 && (
        <motion.section {...enterProps(0.15)} className="space-y-4">
          <h2 className="text-center font-display text-xl">Everyone's award</h2>
          <ul className="grid gap-3 sm:grid-cols-2" data-testid="superlatives">
            {superlatives.map(({ playerId, displayName, isBot, title, reason }) => (
              <li
                key={playerId}
                className="flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-card p-4"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-highlight text-highlight-foreground">
                  <Award className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg leading-tight">{title}</h3>
                  <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <span className="truncate">{displayName}</span>
                    {isBot && <BotBadge />}
                  </div>
                  <p className="text-sm text-muted-foreground">{reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </motion.section>
      )}

      {summary.players.length > 0 && (
        <motion.div
          {...enterProps(0.2)}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <Card className="min-w-0 p-6 lg:col-span-7 flex flex-col justify-between">
            <h2 className="text-xl font-display mb-5 text-center flex items-center justify-center gap-2">
              <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
              Final Podium
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              {podiumSlots.map(
                ({ player, orderClass, heightClass, accentClass, icon: Icon }) => (
                  <div
                    key={player._id}
                    className={`rounded-xl flex min-w-0 flex-col items-center justify-between p-4 border-2 text-center ${orderClass} ${heightClass} ${accentClass}`}
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className={`h-10 w-10 rounded-full flex items-center justify-center border-2 ${
                          player.rank === 1
                            ? "bg-highlight text-highlight-foreground border-highlight"
                            : "bg-background text-foreground border-border"
                        }`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="text-xs font-semibold uppercase text-muted-foreground tabular-nums">
                        {formatOrdinal(player.rank)}
                      </span>
                    </div>

                    <div className="mt-3 w-full space-y-1">
                      <p
                        className="font-semibold truncate"
                        title={player.displayName}
                      >
                        {player.displayName}
                      </p>
                      {player.isBot && <BotBadge />}
                      <p className="text-xl font-display text-primary tabular-nums">
                        {player.score} pts
                      </p>
                    </div>
                  </div>
                )
              )}
            </div>
          </Card>

          <Card className="min-w-0 p-6 lg:col-span-5">
            <h2 className="text-xl font-display mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" aria-hidden="true" />
              Final Scoreboard
            </h2>
            <ul className="space-y-2" data-testid="final-scoreboard">
              {summary.players.map((player) => (
                <li
                  key={player._id}
                  className={`rounded-lg flex items-center justify-between px-3.5 py-2.5 border ${
                    player.rank === 1 && player.score > 0
                      ? "border-highlight bg-highlight/15"
                      : "border-border/60 bg-muted/30"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-md shrink-0 flex items-center justify-center text-xs font-bold tabular-nums ${
                        player.rank === 1 && player.score > 0
                          ? "bg-highlight text-highlight-foreground"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                    >
                      #{player.rank}
                    </span>
                    <span className="font-medium truncate">
                      {player.displayName}
                    </span>
                    {player.isHost && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        Host
                      </Badge>
                    )}
                    {player.isBot && <BotBadge />}
                  </div>
                  <span className="font-bold tabular-nums shrink-0 ml-2">
                    {player.score} pts
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      )}

      <motion.div {...enterProps(0.25)}>
        <Card className="p-6">
          <h2 className="text-xl font-display mb-4 text-center">Match Stats</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div className="rounded-xl p-3 bg-muted/60 space-y-1">
              <Trophy
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display tabular-nums">
                {summary.roundsPlayed}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.roundsPlayed === 1 ? "Round Played" : "Rounds Played"}
              </p>
            </div>
            <div className="rounded-xl p-3 bg-muted/60 space-y-1">
              <ImageIcon
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display tabular-nums">
                {summary.totalImagesGenerated}
              </p>
              <p className="text-xs text-muted-foreground">Images Created</p>
            </div>
            <div className="rounded-xl p-3 bg-muted/60 space-y-1">
              <Users
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display tabular-nums">
                {summary.players.length}
              </p>
              <p className="text-xs text-muted-foreground">Players</p>
            </div>
            <div className="rounded-xl p-3 bg-muted/60 space-y-1">
              <Clock
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display tabular-nums">
                {matchDuration}
              </p>
              <p className="text-xs text-muted-foreground">Match Duration</p>
            </div>
          </div>
        </Card>
      </motion.div>

      {isAnonymousSoloMatch && (
        <div
          className="rounded-xl max-w-2xl mx-auto p-4 border border-primary bg-primary/10 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          data-testid="solo-rematch-signin-banner"
        >
          <div className="space-y-1">
            <p className="font-bold text-base">
              Your gremlins want a rematch — sign in to host full games with friends
            </p>
            <p className="text-xs text-muted-foreground">
              Guest solo matches cap at 2 rounds. Sign in with email for unlimited rooms, custom prompt packs, and full parties.
            </p>
          </div>
          <Button
            onClick={handleHostIntent}
            className="shrink-0"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Sign In with Email
          </Button>
        </div>
      )}

      {isAnonymousGuestHostedMatch && (
        <div
          className="rounded-xl max-w-2xl mx-auto p-4 border border-primary bg-primary/10 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          data-testid="guest-host-upgrade-banner"
        >
          <div className="space-y-1">
            <p className="font-bold text-base">
              Loved that round? Sign in with email to keep hosting &amp; unlock the $4.99 Party Pack
            </p>
            <p className="text-xs text-muted-foreground">
              Your free 3-round guest room is complete. Sign in with email to host unlimited rooms, up to 10 rounds, custom decks, and Party Packs.
            </p>
          </div>
          <Button
            onClick={handleHostIntent}
            className="shrink-0"
            data-testid="guest-host-upgrade-cta"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Sign In with Email
          </Button>
        </div>
      )}

      {summary.isHost && !isAnonymousHostBlockedRematch && (
        <motion.div {...enterProps(0.3)}>
          <HostBillingPanel
            surface="game_over"
            returnPath={`/play/${summary.roomId}`}
            roomId={summary.roomId}
            defaultOpen
          />
        </motion.div>
      )}
    </div>
  );
};

export default GameOverPhase;
