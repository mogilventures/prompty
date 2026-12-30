import React, { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Bot,
  Check,
  Clock,
  Crown,
  Download,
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
import { Button } from "@/components/ui/8bit/button";
import { Card } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { useInstantHostRoom } from "@/hooks/useHostIntent";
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
          initial: { opacity: 0, y: 12, scale: 0.98 },
          animate: { opacity: 1, y: 0, scale: 1 },
          transition: { duration: 0.25, delay, ease: EASE_OUT },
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

  const handleHostGame = () => {
    void startHostRoom();
  };

  if (recap === undefined) {
    return (
      <>
        <Header />
        <main className="container mx-auto min-h-screen px-4 pt-24 pb-16 max-w-5xl space-y-6">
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
        <main className="container mx-auto min-h-screen px-4 pt-24 pb-16 flex items-start justify-center">
          <Card className="max-w-lg w-full p-8 text-center space-y-5">
            <Sparkles
              className="h-10 w-10 text-primary mx-auto"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h1 className="font-display text-2xl">Recap Not Found</h1>
              <p className="text-sm text-muted-foreground">
                This match recap either doesn’t exist or the game hasn’t finished yet.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button
                variant="neon"
                onClick={() => void startSoloGame()}
                disabled={isStartingSolo}
                className="active:scale-[0.96] transition-transform duration-150"
              >
                {isStartingSolo ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                Try Solo vs AI Gremlins
              </Button>
              <Button
                variant="outline"
                asChild
                className="active:scale-[0.96] transition-transform duration-150"
              >
                <Link to="/">
                  <Home className="h-4 w-4 mr-2" aria-hidden="true" />
                  Back to Home
                </Link>
              </Button>
            </div>
          </Card>
        </main>
      </>
    );
  }

  const topWinners = recap.podium.filter((p) => p.rank === 1 && p.score > 0);
  const podiumPlayers = recap.podium.slice(0, 3);
  const matchDuration = formatMatchDuration(recap.startedAt, recap.finishedAt);

  const headline =
    topWinners.length === 1
      ? `${formatPlayerWithBot(topWinners[0].displayName, topWinners[0].isBot)} Wins!`
      : topWinners.length > 1
        ? `Tie: ${topWinners.map((w) => formatPlayerWithBot(w.displayName, w.isBot)).join(" & ")}`
        : "Match Complete!";

  const subheadline =
    topWinners.length === 1
      ? `Finished on top with ${topWinners[0].score} pts`
      : topWinners.length > 1
        ? `Tied for 1st place with ${topWinners[0].score} pts each`
        : "Check out the highlights from this Prompty match.";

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
        className="container mx-auto min-h-screen px-4 pt-24 pb-16 max-w-5xl space-y-6"
        data-testid="public-recap-page"
      >
        <motion.div {...enterProps(0)}>
          <Card className="p-6 md:p-8 text-center bg-gradient-to-b from-primary/10 via-background to-background border-primary/60">
            <div className="inline-flex items-center gap-2 px-3 py-1 mb-4 border border-primary/40 bg-primary/10 text-xs font-mono uppercase tracking-wider text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Public Match Recap · {recap.roomName}
            </div>

            <h1 className="text-3xl md:text-5xl font-display tracking-wide flex items-center justify-center gap-3 flex-wrap">
              {topWinners.length > 0 && (
                <Crown
                  className="h-8 w-8 md:h-10 md:w-10 text-primary shrink-0"
                  aria-hidden="true"
                />
              )}
              <span>{headline}</span>
            </h1>

            <p className="mt-2 text-base md:text-lg text-muted-foreground">
              {subheadline}
            </p>

            {recap.sampleQuestion && (
              <p className="mt-4 max-w-2xl mx-auto text-sm font-mono px-4 py-2 border border-border bg-muted/40">
                Sample Prompt: “{recap.sampleQuestion}”
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {recap.promptPackCategories.length > 0 ? (
                recap.promptPackCategories.map((category) => (
                  <Badge
                    key={category}
                    variant="secondary"
                    className="rounded-none font-mono text-xs"
                  >
                    {getPromptPackLabel(category)}
                  </Badge>
                ))
              ) : (
                <Badge
                  variant="outline"
                  className="rounded-none font-mono text-xs"
                >
                  All Mix Prompt Pack
                </Badge>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="outline"
                size="default"
                onClick={() => void handleExportCard("square")}
                disabled={exportingAspect !== null}
                className="active:scale-[0.96] transition-transform duration-150"
                data-testid="recap-export-square"
              >
                {exportingAspect === "square" ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <Square className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                {canShareFiles ? "Share 1:1 Card" : "Download 1:1 Card"}
              </Button>

              <Button
                variant="outline"
                size="default"
                onClick={() => void handleExportCard("story")}
                disabled={exportingAspect !== null}
                className="active:scale-[0.96] transition-transform duration-150"
                data-testid="recap-export-story"
              >
                {exportingAspect === "story" ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <Smartphone className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                {canShareFiles ? "Share 9:16 Reels/Story" : "Download 9:16 Reels/Story"}
              </Button>

              <Button
                variant="outline"
                size="default"
                onClick={() => void handleCopyRecapLink()}
                className="active:scale-[0.96] transition-transform duration-150"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 mr-2 text-success" aria-hidden="true" />
                ) : (
                  <Link2 className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                {copiedLink ? "Link Copied" : "Copy Recap Link"}
              </Button>
            </div>
          </Card>
        </motion.div>

        {recap.podium.length > 0 && (
          <motion.div
            {...enterProps(0.06)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <Card className="p-6 lg:col-span-7 flex flex-col justify-between">
              <h2 className="text-lg font-display mb-5 text-center flex items-center justify-center gap-2">
                <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
                Final Podium
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                {podiumSlots.map(
                  ({ player, orderClass, heightClass, accentClass, icon: Icon }) => (
                    <div
                      key={`${player.rank}-${player.displayName}`}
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

            <Card className="p-6 lg:col-span-5">
              <h2 className="text-lg font-display mb-4 flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                Match Stats
              </h2>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3 border border-border bg-muted/30 space-y-1">
                  <Trophy
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display font-bold tabular-nums">
                    {recap.roundsPlayed}
                  </p>
                  <p className="text-xs text-muted-foreground">Rounds Played</p>
                </div>
                <div className="p-3 border border-border bg-muted/30 space-y-1">
                  <ImageIcon
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display font-bold tabular-nums">
                    {recap.totalImagesGenerated}
                  </p>
                  <p className="text-xs text-muted-foreground">Images Made</p>
                </div>
                <div className="p-3 border border-border bg-muted/30 space-y-1">
                  <Users
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display font-bold tabular-nums">
                    {recap.podium.length}
                  </p>
                  <p className="text-xs text-muted-foreground">Players</p>
                </div>
                <div className="p-3 border border-border bg-muted/30 space-y-1">
                  <Clock
                    className="h-4 w-4 mx-auto text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-display font-bold tabular-nums">
                    {matchDuration}
                  </p>
                  <p className="text-xs text-muted-foreground">Duration</p>
                </div>
              </div>
            </Card>
          </motion.div>
        )}

        <motion.div {...enterProps(0.12)}>
          <Card className="p-6">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="text-lg font-display flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                Winning Gallery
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
                <p className="text-sm text-muted-foreground">
                  No winning highlights were recorded for this match.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {allWinningImages.map((winner) => (
                  <article
                    key={`${winner.roundNumber}-${winner.imageId}`}
                    className="flex flex-col border-2 border-border bg-card overflow-hidden"
                  >
                    <div className="relative aspect-square bg-muted overflow-hidden">
                      <img
                        src={winner.imageUrl}
                        alt={`Round ${winner.roundNumber} winning artwork: ${winner.promptText}`}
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
                              className="rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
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

        <motion.div {...enterProps(0.18)}>
          <Card className="p-6 md:p-8 text-center border-2 border-primary bg-primary/5 space-y-4">
            <h2 className="font-display text-xl md:text-2xl">
              Think you can beat these prompts?
            </h2>
            <p className="text-sm md:text-base text-muted-foreground max-w-xl mx-auto">
              Jump straight into this prompt pack against AI Gremlins with zero signup, or host a full room with friends.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button
                variant="neon"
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
                className="active:scale-[0.96] transition-transform duration-150"
                data-testid="recap-play-pack-solo-cta"
              >
                {isStartingSolo ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                {isStartingSolo
                  ? "Summoning Gremlins..."
                  : "Play this prompt pack (Solo)"}
              </Button>

              <Button
                variant="outline"
                size="lg"
                onClick={handleHostGame}
                disabled={isCreatingRoom}
                className="active:scale-[0.96] transition-transform duration-150"
                data-testid="recap-host-game-cta"
              >
                {isCreatingRoom ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                )}
                {isCreatingRoom ? "Creating Room..." : "Host a game with friends"}
              </Button>
            </div>
            <div className="pt-2 flex items-center justify-center gap-2 text-xs font-mono text-muted-foreground">
              {canShareFiles ? (
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>app.prompty.games</span>
            </div>
          </Card>
        </motion.div>
      </main>
    </>
  );
};

export default RecapPage;
