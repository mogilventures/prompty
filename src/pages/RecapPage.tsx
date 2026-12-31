import React, { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Bot,
  Check,
  ChevronDown,
  Clock,
  Crown,
  Home,
  ImageIcon,
  Link2,
  Loader2,
  Medal,
  Share2,
  Smartphone,
  Sparkles,
  Square,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { getPromptPackLabel } from "../../convex/lib/promptPacks";
import Header from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { useInstantHostRoom } from "@/hooks/useHostIntent";
import { cn } from "@/lib/utils";
import {
  canNativeShareFiles,
  downloadGameOverCard,
  shareGameOverCard,
  type GameOverCardInput,
  type RecapCardAspect,
} from "@/lib/recapCard";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const DEFAULT_CONVEX_SITE_URL = "https://jovial-leopard-598.convex.site";

function resolveConvexSiteUrl(): string {
  const raw = import.meta.env.VITE_CONVEX_URL;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim().replace(/\/+$/, "").replace(/\.convex\.cloud$/, ".convex.site");
  }
  return DEFAULT_CONVEX_SITE_URL;
}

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

const RecapPage: React.FC = () => {
  const { recapId } = useParams<{ recapId: string }>();
  const reduceMotion = useReducedMotion() ?? false;
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("recap");

  const recap = useQuery(
    api.game.getPublicGameRecap,
    recapId ? { recapId } : "skip"
  );

  const [copiedLink, setCopiedLink] = useState(false);
  const [exportingAspect, setExportingAspect] = useState<RecapCardAspect | null>(
    null
  );

  const allWinningImages = useMemo(() => {
    if (!recap) return [];
    return recap.roundHighlights.flatMap((round) =>
      round.winners.map((winner) => ({
        ...winner,
        question: round.question,
      }))
    );
  }, [recap]);

  const canShareFiles = canNativeShareFiles();
  const publicRecapId = recap?.recapId ?? recapId;
  const currentHost =
    typeof window !== "undefined" ? window.location.host : "prompty.games";
  const canonicalUrl =
    typeof window !== "undefined" && publicRecapId
      ? `${window.location.origin}/recap/${encodeURIComponent(publicRecapId)}`
      : "";
  const ogImageUrl = publicRecapId
    ? `${resolveConvexSiteUrl()}/og/recap-image?id=${encodeURIComponent(publicRecapId)}`
    : "";

  const enterProps = (delay = 0) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10, scale: 0.98 },
          animate: { opacity: 1, y: 0, scale: 1 },
          transition: { duration: 0.22, delay, ease: EASE_OUT },
        };

  const handleCopyRecapLink = async () => {
    if (!canonicalUrl) return;
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopiedLink(true);
      toast.success("Public recap link copied!");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Could not copy recap link");
    }
  };

  const buildCardPayload = (aspect: RecapCardAspect): GameOverCardInput | null => {
    if (!recap) return null;
    const topWinners = recap.podium.filter((p) => p.rank === 1 && p.score > 0);
    const cardHeadline =
      topWinners.length === 1
        ? `${formatPlayerWithBot(topWinners[0].displayName, topWinners[0].isBot)} Wins!`
        : topWinners.length > 1
          ? `Tie: ${topWinners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")}`
          : recap.roomName;

    const featured = allWinningImages[0];
    return {
      recapId: publicRecapId,
      roomName: recap.roomName,
      roomCode: recap.isPrivate ? undefined : recap.roomCode,
      headline: cardHeadline,
      featuredQuestion:
        featured?.question ?? recap.sampleQuestion ?? "Prompty Match",
      featuredPromptText:
        featured?.promptText ?? "Play a round and generate your own chaos!",
      featuredAuthorName:
        featured?.authorName ?? topWinners[0]?.displayName ?? "Champion",
      featuredAuthorIsBot:
        featured !== undefined
          ? Boolean(featured.authorIsBot)
          : topWinners.length === 1 && Boolean(topWinners[0].isBot),
      featuredVoteCount: featured?.voteCount ?? 0,
      featuredImageUrl: featured?.imageUrl ?? "",
      podium: recap.podium.slice(0, 3),
      aspect,
    };
  };

  const handleExportCard = async (aspect: RecapCardAspect) => {
    const payload = buildCardPayload(aspect);
    if (!payload || exportingAspect) return;

    setExportingAspect(aspect);
    try {
      if (canShareFiles) {
        const result = await shareGameOverCard(payload);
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
        await downloadGameOverCard(payload);
        toast.success(
          aspect === "story"
            ? "Downloaded 9:16 Story recap card!"
            : "Downloaded 1:1 Square recap card!"
        );
      }
    } catch {
      toast.error("Could not generate recap card");
    } finally {
      setExportingAspect(null);
    }
  };

  if (recap === undefined) {
    return (
      <>
        <Header />
        <main className="container mx-auto min-h-screen px-4 pt-8 pb-16 max-w-5xl space-y-6">
          <Card className="p-8 space-y-4">
            <Skeleton className="h-8 w-52 mx-auto" />
            <Skeleton className="h-12 w-72 mx-auto" />
            <div className="grid grid-cols-3 gap-4 pt-4">
              <Skeleton className="h-28" />
              <Skeleton className="h-36" />
              <Skeleton className="h-24" />
            </div>
          </Card>
          <Card className="p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Skeleton className="aspect-square" />
              <Skeleton className="aspect-square" />
              <Skeleton className="aspect-square" />
            </div>
          </Card>
        </main>
      </>
    );
  }

  if (recap === null) {
    return (
      <>
        <Helmet>
          <title>Recap Not Found — Prompty</title>
          <meta
            name="description"
            content="This match recap is unavailable or the game has not finished yet."
          />
        </Helmet>
        <Header />
        <main className="container mx-auto min-h-screen px-4 pt-12 pb-16 flex items-start justify-center">
          <Card className="max-w-lg w-full p-8 text-center space-y-5">
            <Sparkles
              className="h-10 w-10 text-primary mx-auto"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h1 className="font-display text-2xl">Recap Not Found</h1>
              <p className="text-sm text-muted-foreground">
                This match recap either doesn&apos;t exist or the game hasn&apos;t finished yet.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button
                onClick={() => void startSoloGame()}
                disabled={isStartingSolo}
              >
                {isStartingSolo ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="h-4 w-4" aria-hidden="true" />
                )}
                Play Solo — Free
              </Button>
              <Button variant="outline" asChild>
                <Link to="/">
                  <Home className="h-4 w-4" aria-hidden="true" />
                  Back to Home
                </Link>
              </Button>
            </div>
          </Card>
        </main>
      </>
    );
  }

  const hasArtwork = recap.totalImagesGenerated > 0 && allWinningImages.length > 0;
  const featuredWinner = allWinningImages[0] ?? null;
  const topWinners = recap.podium.filter((p) => p.rank === 1 && p.score > 0);
  const podiumPlayers = recap.podium.slice(0, 3);
  const matchDuration = formatMatchDuration(recap.startedAt, recap.finishedAt);

  const headline =
    recap.totalImagesGenerated === 0
      ? "Match Ended Early"
      : topWinners.length === 1
        ? `${formatPlayerWithBot(topWinners[0].displayName, topWinners[0].isBot)} Wins!`
        : topWinners.length > 1
          ? `Tie: ${topWinners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")}`
          : "Match Complete";

  const subheadline =
    recap.totalImagesGenerated === 0
      ? "No AI artwork was generated in this room before the match wrapped up."
      : topWinners.length === 1
        ? `Champion with ${topWinners[0].score} pts across ${recap.roundsPlayed} ${recap.roundsPlayed === 1 ? "round" : "rounds"}`
        : topWinners.length > 1
          ? `Tied for 1st place with ${topWinners[0].score} pts each`
          : "Check out the highlights from this Prompty match.";

  const podiumSlots = [
    podiumPlayers[1]
      ? {
          player: podiumPlayers[1],
          orderClass: "order-2 sm:order-1",
          heightClass: "sm:min-h-[220px]",
          accentClass: "border-border bg-secondary/70",
          icon: Medal,
        }
      : null,
    podiumPlayers[0]
      ? {
          player: podiumPlayers[0],
          orderClass: "order-1 sm:order-2",
          heightClass: "sm:min-h-[250px]",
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

  return (
    <>
      <Helmet>
        <title>{recap.roomName} Recap — Prompty</title>
        <meta
          name="description"
          content={`${headline} See the winning AI prompts, artwork highlights, and final podium from ${recap.roomName}.`}
        />
        {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Prompty" />
        <meta property="og:title" content={`${headline} — ${recap.roomName} Recap`} />
        <meta
          property="og:description"
          content={`${headline} See the winning AI prompts, artwork highlights, and final podium from ${recap.roomName}.`}
        />
        {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
        {ogImageUrl && <meta property="og:image" content={ogImageUrl} />}
        {ogImageUrl && <meta property="og:image:type" content="image/jpeg" />}
        {ogImageUrl && <meta property="og:image:width" content="1200" />}
        {ogImageUrl && <meta property="og:image:height" content="630" />}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`${headline} — ${recap.roomName} Recap`} />
        <meta
          name="twitter:description"
          content={`${headline} See the winning AI prompts, artwork highlights, and final podium from ${recap.roomName}.`}
        />
        {ogImageUrl && <meta name="twitter:image" content={ogImageUrl} />}
      </Helmet>

      <Header />
      <main
        className="container mx-auto min-h-screen px-4 pt-8 pb-16 max-w-5xl space-y-6"
        data-testid="public-recap-page"
      >
        <motion.div {...enterProps(0)}>
          <Card className="p-5 sm:p-7">
            <div
              className={
                hasArtwork
                  ? "grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
                  : "text-center max-w-2xl mx-auto space-y-4"
              }
            >
              {hasArtwork && featuredWinner && (
                <div className="md:col-span-5">
                  <div className="rounded-2xl border border-border bg-background p-2 shadow-sm">
                    <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
                      <img
                        src={featuredWinner.imageUrl}
                        alt={`Winning artwork: ${featuredWinner.promptText}`}
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                      />
                      <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-bold text-highlight-foreground">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        Winning Art
                      </div>
                      <div className="absolute top-2 right-2 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground tabular-nums">
                        {featuredWinner.voteCount}{" "}
                        {featuredWinner.voteCount === 1 ? "vote" : "votes"}
                      </div>
                    </div>
                    <div className="px-2 pt-2.5 pb-1 space-y-0.5">
                      <p className="text-xs text-muted-foreground line-clamp-1">
                        {featuredWinner.question}
                      </p>
                      <p className="text-sm font-medium leading-snug text-foreground">
                        “{featuredWinner.promptText}”
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className={hasArtwork ? "md:col-span-7 space-y-4 text-left" : "space-y-4"}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="rounded-full inline-flex max-w-full items-center gap-2 px-3 py-1 bg-primary/10 text-xs font-semibold text-primary">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Match Recap · {recap.roomName}</span>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={exportingAspect !== null}
                        data-testid="recap-share-menu"
                      >
                        {exportingAspect !== null ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        Share
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-52">
                      <DropdownMenuItem
                        onClick={() => void handleCopyRecapLink()}
                      >
                        {copiedLink ? (
                          <Check className="mr-2 h-4 w-4 text-success" aria-hidden="true" />
                        ) : (
                          <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
                        )}
                        {copiedLink ? "Recap Link Copied" : "Copy Recap Link"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => void handleExportCard("square")}
                        data-testid="recap-export-square"
                      >
                        <Square className="mr-2 h-4 w-4" aria-hidden="true" />
                        {canShareFiles ? "Share 1:1 Card" : "Download 1:1 Card"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => void handleExportCard("story")}
                        data-testid="recap-export-story"
                      >
                        <Smartphone className="mr-2 h-4 w-4" aria-hidden="true" />
                        {canShareFiles
                          ? "Share 9:16 Reels/Story"
                          : "Download 9:16 Reels/Story"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div>
                  <h1
                    className={cn(
                      "text-3xl sm:text-4xl font-display flex items-center gap-2.5 flex-wrap",
                      !hasArtwork && "justify-center"
                    )}
                  >
                    {recap.totalImagesGenerated > 0 && topWinners.length > 0 && (
                      <Crown
                        className="h-8 w-8 text-highlight shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{headline}</span>
                  </h1>
                  <p className="mt-1.5 text-base text-muted-foreground">
                    {subheadline}
                  </p>
                </div>

                <div
                  className={cn(
                    "flex flex-wrap items-center gap-2",
                    !hasArtwork && "justify-center"
                  )}
                >
                  {recap.promptPackCategories.length > 0 ? (
                    recap.promptPackCategories.map((category) => (
                      <Badge key={category} variant="secondary">
                        {getPromptPackLabel(category)}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline">All Mix Prompt Pack</Badge>
                  )}
                </div>

                <div
                  className={
                    hasArtwork
                      ? "flex flex-col sm:flex-row gap-2.5 pt-2"
                      : "flex flex-col sm:flex-row justify-center gap-2.5 pt-2"
                  }
                >
                  <Button
                    size="lg"
                    onClick={() =>
                      void startSoloGame({
                        categories:
                          recap.promptPackCategories.length > 0
                            ? recap.promptPackCategories
                            : undefined,
                      })
                    }
                    disabled={isStartingSolo}
                    data-testid="recap-play-pack-solo-cta"
                  >
                    {isStartingSolo ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isStartingSolo ? "Starting Match..." : "Play this pack"}
                  </Button>

                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => void startHostRoom()}
                    disabled={isCreatingRoom}
                    data-testid="recap-host-game-cta"
                  >
                    {isCreatingRoom ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Users className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isCreatingRoom ? "Creating Room..." : "Host a game"}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>

        {recap.totalImagesGenerated > 0 && recap.podium.length > 0 && (
          <motion.div
            {...enterProps(0.05)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <Card className="p-6 lg:col-span-7 flex flex-col justify-between">
              <h2 className="text-xl font-display mb-5 text-center flex items-center justify-center gap-2">
                <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
                Final Podium
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                {podiumSlots.map(
                  ({ player, orderClass, heightClass, accentClass, icon: Icon }) => (
                    <div
                      key={`${player.rank}-${player.displayName}`}
                      className={`rounded-xl flex flex-col items-center justify-between p-4 border-2 text-center ${orderClass} ${heightClass} ${accentClass}`}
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
                        <div className="min-h-6 flex items-center justify-center">
                          {player.isBot && (
                            <Badge
                              variant="outline"
                              className="gap-1 px-2 border-warning/60 bg-warning/20 text-foreground"
                            >
                              <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                              BOT
                            </Badge>
                          )}
                        </div>
                        <p className="text-xl font-display text-primary tabular-nums">
                          {player.score} pts
                        </p>
                      </div>
                    </div>
                  )
                )}
              </div>
            </Card>

            <Card className="p-6 lg:col-span-5">
              <h2 className="text-xl font-display mb-4 flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                Match Stats
              </h2>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl p-3 bg-muted/60 space-y-1">
                  <Trophy
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display tabular-nums">
                    {recap.roundsPlayed}
                  </p>
                  <p className="text-xs text-muted-foreground">Rounds Played</p>
                </div>
                <div className="rounded-xl p-3 bg-muted/60 space-y-1">
                  <ImageIcon
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display tabular-nums">
                    {recap.totalImagesGenerated}
                  </p>
                  <p className="text-xs text-muted-foreground">Images Made</p>
                </div>
                <div className="rounded-xl p-3 bg-muted/60 space-y-1">
                  <Users
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display tabular-nums">
                    {recap.podium.length}
                  </p>
                  <p className="text-xs text-muted-foreground">Players</p>
                </div>
                <div className="rounded-xl p-3 bg-muted/60 space-y-1">
                  <Clock
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display tabular-nums">
                    {matchDuration}
                  </p>
                  <p className="text-xs text-muted-foreground">Duration</p>
                </div>
              </div>
            </Card>
          </motion.div>
        )}

        <motion.div {...enterProps(0.1)}>
          <Card className="p-6">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="text-xl font-display flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                Winning Gallery
              </h2>
              {allWinningImages.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {allWinningImages.length}{" "}
                  {allWinningImages.length === 1 ? "highlight" : "highlights"}
                </span>
              )}
            </div>

            {recap.totalImagesGenerated === 0 || allWinningImages.length === 0 ? (
              <div
                className="rounded-xl py-10 px-4 text-center border border-dashed border-border space-y-2"
                data-testid="recap-empty-gallery"
              >
                <ImageIcon
                  className="h-8 w-8 mx-auto text-muted-foreground/60"
                  aria-hidden="true"
                />
                <p className="font-medium text-foreground">
                  {recap.totalImagesGenerated === 0
                    ? "No artwork was generated in this match"
                    : "No winning highlights were recorded for this match."}
                </p>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  {recap.totalImagesGenerated === 0
                    ? "Start a fresh solo round or host a room with friends to create a shareable gallery of winning AI art."
                    : "Images were generated, but no winning votes were recorded before the match wrapped up."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {allWinningImages.map((winner) => (
                  <article
                    key={`${winner.roundNumber}-${winner.imageId}`}
                    className="flex flex-col rounded-2xl border border-border/60 bg-card p-2 overflow-hidden"
                  >
                    <div className="relative aspect-square rounded-lg bg-muted overflow-hidden">
                      <img
                        src={winner.imageUrl}
                        alt={`Round ${winner.roundNumber} winning artwork: ${winner.promptText}`}
                        loading="lazy"
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                      />
                      <div className="rounded-md absolute top-2 left-2 px-2 py-0.5 bg-background/90 text-xs font-semibold tabular-nums">
                        Round {winner.roundNumber}
                      </div>
                      <div className="rounded-md absolute top-2 right-2 px-2 py-0.5 bg-primary text-primary-foreground text-xs font-bold tabular-nums">
                        {winner.voteCount}{" "}
                        {winner.voteCount === 1 ? "vote" : "votes"}
                      </div>
                    </div>

                    <div className="px-2 pt-3 pb-1 flex flex-col flex-1 justify-between gap-3">
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {winner.question}
                        </p>
                        <p className="text-sm font-medium leading-snug">
                          “{winner.promptText}”
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-xs">
                        <span className="font-medium text-primary truncate inline-flex items-center gap-1.5">
                          <span>by {winner.authorName}</span>
                          {winner.authorIsBot && (
                            <Badge
                              variant="outline"
                              className="gap-1 px-2 border-warning/60 bg-warning/20 text-foreground"
                            >
                              <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                              BOT
                            </Badge>
                          )}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </motion.div>

        <p className="text-center text-xs text-muted-foreground pt-2">
          Shared from {currentHost}
        </p>
      </main>
    </>
  );
};

export default RecapPage;
