import React, { useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Bot,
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
  Sparkles,
  Square,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/8bit/button";
import { GameImage } from "@/components/game/GameImage";
import { Card } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { HostBillingPanel } from "@/components/billing/HostBillingPanel";
import { useTrackEvent, useTrackOnce } from "@/hooks/useAnalytics";
import { useAuth } from "@/hooks/useAuth";
import { useCheckoutSuccessToast } from "@/hooks/useCheckoutSuccessToast";
import { useHostIntent, useInstantHostRoom } from "@/hooks/useHostIntent";
import { buildInviteUrl } from "@/lib/inviteUrl";
import {
  canNativeShareFiles,
  downloadGameOverCard,
  shareGameOverCard,
  type GameOverCardInput,
  type RecapCardAspect,
} from "@/lib/recapCard";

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

function formatOrdinal(rank: number): string {
  if (rank === 1) return "1st";
  if (rank === 2) return "2nd";
  if (rank === 3) return "3rd";
  return `${rank}th`;
}

function formatPlayerWithBot(name: string, isBot?: boolean): string {
  return isBot ? `${name} [BOT]` : name;
}

function buildShareableRecap(summary: GameSummaryData, origin: string): string {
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
  const [copiedRecap, setCopiedRecap] = useState(false);
  const [copiedRecapUrl, setCopiedRecapUrl] = useState(false);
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
          className="w-full active:scale-[0.96] transition-transform duration-150"
        >
          <Home className="h-4 w-4 mr-2" />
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
      setCopiedRecapUrl(true);
      toast.success("Public recap link copied!");
      setTimeout(() => setCopiedRecapUrl(false), 2000);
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
          accentClass: "border-primary bg-primary/10",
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
              <Crown
                className="h-8 w-8 md:h-10 md:w-10 text-primary shrink-0"
                aria-hidden="true"
              />
            )}
            <span>{headline}</span>
            {topWinners.length === 1 && topWinners[0].isBot && (
              <Badge
                variant="outline"
                className="rounded-none text-xs px-2 py-0.5 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                data-testid="winner-bot-badge"
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                BOT
              </Badge>
            )}
          </h1>

          <p className="mt-2 text-base md:text-lg text-muted-foreground">
            {subheadline}
          </p>

          {isAnonymousSoloMatch && (
            <div
              className="mt-6 max-w-2xl mx-auto p-4 border-2 border-primary bg-primary/10 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4"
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
                variant="neon"
                size="default"
                onClick={handleHostIntent}
                className="shrink-0 active:scale-[0.96] transition-transform duration-150"
              >
                <Mail className="h-4 w-4 mr-2" aria-hidden="true" />
                Sign In with Email
              </Button>
            </div>
          )}

          {isAnonymousGuestHostedMatch && (
            <div
              className="mt-6 max-w-2xl mx-auto p-4 border-2 border-primary bg-primary/10 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4"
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
                variant="neon"
                size="default"
                onClick={handleHostIntent}
                className="shrink-0 active:scale-[0.96] transition-transform duration-150"
                data-testid="guest-host-upgrade-cta"
              >
                <Mail className="h-4 w-4 mr-2" aria-hidden="true" />
                Sign In with Email
              </Button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {summary.isHost && !isAnonymousHostBlockedRematch ? (
              <Button
                variant="neon"
                size="lg"
                onClick={handlePlayAgainClick}
                disabled={isRestarting}
                className="min-w-[170px] active:scale-[0.96] transition-transform duration-150"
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
                className="inline-flex items-center gap-2 px-4 py-2.5 border-2 border-border bg-secondary/50 text-sm text-muted-foreground"
                role="status"
              >
                <Loader2
                  className="h-4 w-4 animate-spin text-primary"
                  aria-hidden="true"
                />
                <span>Waiting for host to start a rematch</span>
              </div>
            ) : null}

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
                isAnonymousUser
                  ? isAnonymousHostBlockedRematch
                    ? handleHostIntent
                    : () => void startHostRoom()
                  : () => navigate("/app/dashboard")
              }
              disabled={isCreatingRoom}
              className="h-auto min-h-11 py-2 text-sm active:scale-[0.96] transition-transform duration-150 sm:text-base"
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

          <div className="mt-5 pt-5 border-t border-border/70 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExportHighlightCard("square")}
              disabled={exportingAspect !== null}
              className="active:scale-[0.96] transition-transform duration-150"
              data-testid="export-recap-square"
            >
              {exportingAspect === "square" ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              )}
              {canShareFiles ? "Share 1:1 Card" : "1:1 Share Card"}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExportHighlightCard("story")}
              disabled={exportingAspect !== null}
              className="active:scale-[0.96] transition-transform duration-150"
              data-testid="export-recap-story"
            >
              {exportingAspect === "story" ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
              ) : (
                <Smartphone className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              )}
              {canShareFiles ? "Share 9:16 Reels/Story" : "9:16 Reels / Story Card"}
            </Button>

            {publicRecapId && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyRecapLink()}
                  className="active:scale-[0.96] transition-transform duration-150"
                  data-testid="copy-public-recap-link"
                >
                  {copiedRecapUrl ? (
                    <Check className="h-3.5 w-3.5 mr-1.5 text-success" aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  )}
                  {copiedRecapUrl ? "Recap URL Copied" : "Copy Public Recap URL"}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(`/recap/${publicRecapId}`)}
                  className="active:scale-[0.96] transition-transform duration-150"
                >
                  <ExternalLink className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Open Public Page
                </Button>
              </>
            )}
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <span>Room Code:</span>
            <button
              type="button"
              onClick={handleCopyRoomCode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-border bg-muted/60 font-mono text-sm font-semibold text-foreground hover:border-primary/60 transition-[border-color,transform] duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={`Copy room code ${summary.roomCode}`}
            >
              <span>{summary.roomCode}</span>
              <CopyStatusIcon copied={copiedCode} reduceMotion={reduceMotion} />
            </button>
          </div>
        </Card>
      </motion.div>

      {summary.players.length > 0 && (
        <motion.div
          {...enterProps(0.06)}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <Card className="min-w-0 p-6 lg:col-span-7 flex flex-col justify-between">
            <h2 className="text-lg font-display mb-5 text-center flex items-center justify-center gap-2">
              <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
              Final Podium
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              {podiumSlots.map(
                ({ player, orderClass, heightClass, accentClass, icon: Icon }) => (
                  <div
                    key={player._id}
                    className={`flex min-w-0 flex-col items-center justify-between p-4 border-2 text-center ${orderClass} ${heightClass} ${accentClass}`}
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

                    <div className="mt-3 w-full space-y-1">
                      <p
                        className="font-semibold truncate"
                        title={player.displayName}
                      >
                        {player.displayName}
                      </p>
                      {player.isBot && (
                        <Badge
                          variant="outline"
                          className="rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                        >
                          <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                          BOT
                        </Badge>
                      )}
                      <p className="text-lg font-display font-bold text-primary tabular-nums">
                        {player.score} pts
                      </p>
                    </div>
                  </div>
                )
              )}
            </div>
          </Card>

          <Card className="min-w-0 p-6 lg:col-span-5">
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
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 shrink-0 flex items-center justify-center text-xs font-mono font-bold tabular-nums ${
                        player.rank === 1 && player.score > 0
                          ? "bg-primary text-primary-foreground"
                          : "bg-foreground text-background"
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
                    {player.isBot && (
                      <Badge
                        variant="outline"
                        className="rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                      >
                        <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                        BOT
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

      {summary.isHost && !isAnonymousHostBlockedRematch && (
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
              <Trophy
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.roundsPlayed}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.roundsPlayed === 1 ? "Round Played" : "Rounds Played"}
              </p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <ImageIcon
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.totalImagesGenerated}
              </p>
              <p className="text-xs text-muted-foreground">Images Created</p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <Users
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
              <p className="text-2xl font-display font-bold tabular-nums">
                {summary.players.length}
              </p>
              <p className="text-xs text-muted-foreground">Players</p>
            </div>
            <div className="p-3 border border-border bg-muted/30 space-y-1">
              <Clock
                className="h-5 w-5 mx-auto text-primary"
                aria-hidden="true"
              />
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
                    className="flex min-w-0 flex-col border-2 border-border bg-card overflow-hidden"
                  >
                    <div className="relative aspect-square bg-muted overflow-hidden">
                      <GameImage
                        src={winner.imageUrl}
                        alt={`Round ${winner.roundNumber} winning image: ${winner.promptText}`}
                        loading="lazy"
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0_/_0.1)] dark:outline-[oklch(1_0_0_/_0.1)]"
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 bg-background/90 border border-foreground text-xs font-mono font-semibold tabular-nums">
                        Round {winner.roundNumber}
                      </div>
                      <div className="absolute top-2 right-2 px-2 py-0.5 bg-primary text-primary-foreground text-xs font-mono font-bold tabular-nums">
                        {winner.voteCount}{" "}
                        {winner.voteCount === 1 ? "vote" : "votes"}
                      </div>
                    </div>

                    <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {winner.question}
                        </p>
                        <p className="text-sm font-medium leading-snug [overflow-wrap:anywhere]">
                          “{winner.promptText}”
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                        <span className="text-xs font-medium text-primary min-w-0 inline-flex items-center gap-1.5">
                          <span className="truncate">by {winner.authorName}</span>
                          {winner.authorIsBot && (
                            <Badge
                              variant="outline"
                              className="rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                              BOT
                            </Badge>
                          )}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadImage(winner)}
                          disabled={isDownloading}
                          aria-label={`Download Round ${winner.roundNumber} winning image`}
                          className="px-2.5 text-xs active:scale-[0.96] transition-transform duration-150"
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
        </Card>
      </motion.div>
    </div>
  );
};

export default GameOverPhase;
