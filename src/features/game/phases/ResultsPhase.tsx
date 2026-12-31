import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Crown, Download, Facebook, ImageDown, Loader2, MoreHorizontal, Share2, Trophy, Twitter } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BotBadge } from "@/components/game/BotBadge";
import { GameImage } from "@/components/game/GameImage";
import { GenerationErrorBanner } from "@/components/game/GenerationErrorBanner";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import { WinnerConfetti } from "@/components/game/WinnerConfetti";
import type { BasePhaseProps, GameImage as GameImageData, Player } from "@/features/game/types";
import { SPOTLIGHT_STEP, useWinnerSpotlight } from "@/hooks/useWinnerSpotlight";
import { IMAGE_OUTLINE } from "@/lib/imageOutline";
import { canNativeShareFiles, downloadWinnerCard, shareWinnerCard } from "@/lib/recapCard";
import { cn } from "@/lib/utils";
import { GAME_CONFIG as SCORING } from "../../../../convex/lib/constants";

const SHARE_TEXT = "Check out this winning AI-generated image!";

function formatVotes(count: number) {
  return `${count} ${count === 1 ? "vote" : "votes"}`;
}

function SpotlightStep({
  isVisible,
  className,
  children,
}: {
  isVisible: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const hiddenTransform = reduceMotion ? "none" : "translateY(8px) scale(0.97)";

  return (
    <motion.div
      initial={false}
      animate={{
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? "translateY(0px) scale(1)" : hiddenTransform,
      }}
      transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function VoteTally({ images, isCounted }: { images: GameImageData[]; isCounted: boolean }) {
  const mostVotes = Math.max(1, ...images.map((image) => image.voteCount));

  return (
    <ul
      className="mx-auto grid max-w-xl gap-1.5 sm:gap-3"
      style={{ gridTemplateColumns: `repeat(${images.length}, minmax(0, 1fr))` }}
      aria-label="Votes per image"
      data-testid="vote-tally"
    >
      {images.map((image) => (
        <li key={image._id} className="flex min-w-0 flex-col items-center gap-1">
          <span className="flex h-12 w-full items-end overflow-hidden rounded-md bg-muted" aria-hidden="true">
            <span
              className={cn(
                "h-full w-full origin-bottom transition-transform duration-300 ease-out motion-reduce:transition-none",
                image.isWinner ? "bg-highlight" : "bg-primary/60"
              )}
              style={{ transform: `scaleY(${isCounted ? image.voteCount / mostVotes : 0})` }}
            />
          </span>
          <GameImage
            compact
            src={image.imageUrl}
            error={image.error}
            alt={image.promptText}
            className="aspect-square w-full max-w-12 rounded-md object-cover"
          />
          <span className="text-sm font-bold tabular-nums">
            {image.voteCount}
            <span className="sr-only"> {image.voteCount === 1 ? "vote" : "votes"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function WinnerCard({
  image,
  question,
  step,
}: {
  image: GameImageData;
  question: string;
  step: number;
}) {
  return (
    <SpotlightStep
      isVisible={step >= SPOTLIGHT_STEP.winner}
      className="mx-auto w-full max-w-md min-w-0 space-y-3"
    >
      <div className="rounded-2xl bg-highlight p-2 shadow-lg" data-testid="winner-image">
        <GameImage
          src={image.imageUrl}
          error={image.error}
          alt={`Winning image for "${image.promptText}"`}
          crossOrigin="anonymous"
          className={cn("aspect-square w-full rounded-lg object-cover", IMAGE_OUTLINE)}
        />
      </div>
      <p className="text-center text-2xl" data-testid="winner-prompt">
        <JoinedSentence question={question} punchline={image.promptText} />
      </p>
      <SpotlightStep
        isVisible={step >= SPOTLIGHT_STEP.author}
        className="flex flex-wrap items-center justify-center gap-2"
      >
        <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-highlight px-4 py-1.5 font-display font-bold text-highlight-foreground">
          <Crown className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{image.authorName}</span>
        </span>
        {image.authorIsBot && <BotBadge />}
        <span className="text-sm tabular-nums text-muted-foreground">
          {formatVotes(image.voteCount)}
        </span>
      </SpotlightStep>
    </SpotlightStep>
  );
}

const ResultsPhase: React.FC<BasePhaseProps> = ({ gameState, timeRemaining }) => {
  const { players, images, round, room } = gameState;
  const question = round?.question || "Round Results";
  const [isExportingCard, setIsExportingCard] = useState(false);

  const winningImages = images.filter((image) => image.isWinner);
  const primaryWinner = winningImages[0];
  const isTie = winningImages.length > 1;
  const step = useWinnerSpotlight(primaryWinner !== undefined);
  const canShareCard = canNativeShareFiles();
  const roundNumber = room.currentRound ?? 1;
  const isFinalRound = roundNumber >= room.totalRounds;
  const pointsPerWinner = primaryWinner
    ? Math.floor(SCORING.POINTS_PER_WIN / winningImages.length)
    : 0;
  const rankedPlayers = [...players].sort((a, b) => b.score - a.score);

  const getRoundPoints = (player: Player) => {
    if (!primaryWinner) return 0;
    const wonImages = winningImages.filter((image) => image.authorPlayerId === player._id).length;
    return wonImages * pointsPerWinner + (player.hasVoted ? SCORING.POINTS_PER_VOTE : 0);
  };

  const downloadRawImage = async () => {
    try {
      const response = await fetch(primaryWinner.imageUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const url = window.URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `prompty-round-${roundNumber}-winner.webp`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Download failed:", error);
      toast.error("Could not download the image");
    }
  };

  const shareTo = (platform: "twitter" | "facebook") => {
    const text = encodeURIComponent(SHARE_TEXT);
    const url = encodeURIComponent(window.location.href);
    window.open(
      platform === "twitter"
        ? `https://twitter.com/intent/tweet?text=${text}&url=${url}`
        : `https://www.facebook.com/sharer/sharer.php?u=${url}&quote=${text}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const exportWinnerCard = async (mode: "share" | "download") => {
    if (isExportingCard) return;
    const card = {
      roundNumber,
      question,
      promptText: primaryWinner.promptText,
      winnerName: isTie
        ? `${winningImages.length}-Way Tie`
        : primaryWinner.authorName ?? "Round Winner",
      winnerIsBot: !isTie && Boolean(primaryWinner.authorIsBot),
      voteCount: primaryWinner.voteCount,
      imageUrl: primaryWinner.imageUrl,
      isTie,
      tiedCount: winningImages.length,
    };

    setIsExportingCard(true);
    try {
      if (mode === "share") {
        const result = await shareWinnerCard(card);
        if (result === "shared") toast.success("Winner card shared!");
        if (result === "downloaded") toast.success("Winner card saved!");
      } else {
        await downloadWinnerCard(card);
        toast.success("Winner card saved!");
      }
    } catch (error) {
      console.error("Failed to create winner card:", error);
      toast.error("Could not generate the winner card");
    } finally {
      setIsExportingCard(false);
    }
  };

  const PrimaryIcon = isExportingCard ? Loader2 : canShareCard ? Share2 : ImageDown;

  return (
    <div className="min-w-0 space-y-8" data-testid="results-phase">
      <GenerationErrorBanner message={round?.generationError} />
      <AnimatePresence initial={false}>
        {primaryWinner && step >= SPOTLIGHT_STEP.author && <WinnerConfetti key="confetti" />}
      </AnimatePresence>

      <div className="space-y-1 text-center">
        <PhaseHeading>{isFinalRound ? "Final results" : `Round ${roundNumber} results`}</PhaseHeading>
        {!primaryWinner ? (
          <div data-testid="no-votes-state">
            <p className="text-lg font-medium">No votes this round</p>
            <p className="text-sm text-muted-foreground">
              Nobody takes the crown, so scores stay the same.
            </p>
          </div>
        ) : (
          isTie && (
            <p className="text-muted-foreground">
              {winningImages.length} images tied with {formatVotes(primaryWinner.voteCount)} each
            </p>
          )
        )}
      </div>

      {primaryWinner && (
        <>
          <VoteTally images={images} isCounted={step >= SPOTLIGHT_STEP.votes} />

          <div className={cn(isTie && "mx-auto grid max-w-4xl gap-6 sm:grid-cols-2")}>
            {winningImages.map((image) => (
              <WinnerCard key={image._id} image={image} question={question} step={step} />
            ))}
          </div>

          <div className="flex justify-center gap-2">
            <Button
              onClick={() => void exportWinnerCard(canShareCard ? "share" : "download")}
              disabled={isExportingCard}
              data-testid="save-share-winner-card"
            >
              <PrimaryIcon className={cn(isExportingCard && "animate-spin")} aria-hidden="true" />
              {isExportingCard
                ? "Rendering card…"
                : canShareCard
                  ? "Share winner card"
                  : "Save winner card"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More ways to save and share">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canShareCard && (
                  <DropdownMenuItem
                    className="min-h-11 gap-2"
                    onSelect={() => void exportWinnerCard("download")}
                    data-testid="download-winner-card"
                  >
                    <ImageDown className="h-4 w-4" aria-hidden="true" />
                    Save card as PNG
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => void downloadRawImage()}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Save raw image
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => shareTo("twitter")}>
                  <Twitter className="h-4 w-4" aria-hidden="true" />
                  Share on X
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => shareTo("facebook")}>
                  <Facebook className="h-4 w-4" aria-hidden="true" />
                  Share on Facebook
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </>
      )}

      <SpotlightStep isVisible={step >= SPOTLIGHT_STEP.scores}>
        <Card className="mx-auto max-w-2xl p-4 sm:p-6" data-testid="scoreboard">
          <h2 className="mb-4 text-center font-display text-xl">
            {isFinalRound ? "Final scores" : "Scoreboard"}
          </h2>
          <ol className="space-y-2">
            {rankedPlayers.map((player, index) => {
              const roundPoints = getRoundPoints(player);
              const wonRound = winningImages.some((image) => image.authorPlayerId === player._id);

              return (
                <li
                  key={player._id}
                  className={cn(
                    "flex min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2.5",
                    wonRound ? "bg-highlight/20" : "bg-muted/60"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {index === 0 && player.score > 0 && (
                      <Trophy className="h-4 w-4 shrink-0 text-primary" role="img" aria-label="Leading" />
                    )}
                    <span className="truncate font-medium">{player.displayName}</span>
                    {player.isBot && <BotBadge />}
                    {wonRound && (
                      <Crown className="h-4 w-4 shrink-0" role="img" aria-label="Round winner" />
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-3 tabular-nums">
                    {roundPoints > 0 && (
                      <span className="text-sm font-semibold text-success">+{roundPoints}</span>
                    )}
                    <span className="min-w-[3ch] text-right text-lg font-bold">{player.score}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      </SpotlightStep>

      <section className="space-y-4">
        <h2 className="text-center font-display text-xl">All submissions</h2>
        <ul className="flex flex-wrap justify-center gap-3">
          {images.map((image) => (
            <li
              key={image._id}
              className="w-[calc((100%-0.75rem)/2)] space-y-2 rounded-2xl border border-border bg-card p-2 sm:w-[calc((100%-1.5rem)/3)] md:w-[calc((100%-2.25rem)/4)]"
            >
              <GameImage
                src={image.imageUrl}
                error={image.error}
                alt={`Image for "${image.promptText}"`}
                className={cn("aspect-square w-full rounded-lg object-cover", IMAGE_OUTLINE)}
              />
              <div className="space-y-1 px-1 pb-1 text-sm">
                <JoinedSentence question={question} punchline={image.promptText} />
                <p className="truncate text-muted-foreground">
                  {image.authorName} · {formatVotes(image.voteCount)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-center text-muted-foreground tabular-nums">
        {timeRemaining > 0
          ? `${isFinalRound ? "Podium" : "Next round"} in ${timeRemaining}s`
          : isFinalRound
            ? "Tallying the final scores"
            : "Next round coming right up"}
      </p>
    </div>
  );
};

export default ResultsPhase;
