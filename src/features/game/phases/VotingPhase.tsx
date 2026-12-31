import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2, Maximize2, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GameImage } from "@/components/game/GameImage";
import { GenerationErrorBanner } from "@/components/game/GenerationErrorBanner";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import { RevealStage } from "@/components/game/RevealStage";
import type { BasePhaseProps, GameImage as GameImageData } from "@/features/game/types";
import { useRevealSequence } from "@/hooks/useRevealSequence";
import { playGameSfx } from "@/lib/gameSfx";
import { ImpactStyle, triggerWebHaptic } from "@/lib/haptics";
import { IMAGE_OUTLINE } from "@/lib/imageOutline";
import { cn } from "@/lib/utils";
import { isValidVotableImage } from "../../../../convex/lib/gameLogic";

const STRAY_TAP_GUARD_MS = 300;

type VoteState = "none" | "sending" | "confirmed" | "failed";

function getCardLabel(image: GameImageData, position: number) {
  const subject = `image ${position}: ${image.promptText}`;
  if (!isValidVotableImage(image)) return `Failed ${subject}`;
  return image.isOwn ? `View your ${subject}` : `Vote for ${subject}`;
}

function VoteBadge({ state }: { state: VoteState }) {
  if (state === "none") return null;
  const Icon = state === "sending" ? Loader2 : state === "failed" ? RotateCcw : Check;

  return (
    <span
      className={cn(
        "absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold",
        state === "failed"
          ? "bg-destructive text-destructive-foreground"
          : "bg-primary text-primary-foreground"
      )}
    >
      <Icon className={cn("h-3.5 w-3.5", state === "sending" && "animate-spin")} aria-hidden="true" />
      {state === "failed" ? "Tap to retry" : "Your vote"}
    </span>
  );
}

function VotingCard({
  image,
  position,
  voteState,
  onVote,
  onZoom,
}: {
  image: GameImageData;
  position: number;
  voteState: VoteState;
  onVote: () => void;
  onZoom: () => void;
}) {
  const isFailed = !isValidVotableImage(image);
  const isSelected = voteState !== "none";

  return (
    <li className="relative min-w-0" data-testid={`image-card-${position - 1}`}>
      <button
        type="button"
        disabled={isFailed}
        aria-label={getCardLabel(image, position)}
        aria-pressed={image.isOwn || isFailed ? undefined : isSelected}
        onClick={image.isOwn ? onZoom : onVote}
        className={cn(
          "flex h-full w-full flex-col gap-2 rounded-2xl border-2 bg-card p-2 text-left transition-[transform,border-color,background-color] duration-150 ease-out",
          "active:enabled:scale-[0.96] motion-reduce:active:enabled:scale-100",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed",
          voteState === "failed"
            ? "border-destructive"
            : isSelected
              ? "border-primary bg-primary/10"
              : "border-border hover:enabled:border-primary/50"
        )}
      >
        <span className="relative block aspect-square w-full overflow-hidden rounded-lg">
          <GameImage
            src={image.imageUrl}
            error={image.error}
            alt=""
            className={cn("h-full w-full rounded-lg object-cover", !isFailed && IMAGE_OUTLINE)}
          />
          <span
            className="absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-background/90 px-1.5 text-xs font-bold tabular-nums"
            aria-hidden="true"
          >
            {position}
          </span>
          {image.isOwn ? (
            <span
              data-testid="own-image-indicator"
              className="absolute bottom-2 left-2 rounded-full bg-background/90 px-2.5 py-1 text-xs font-bold"
            >
              Yours
            </span>
          ) : (
            <VoteBadge state={voteState} />
          )}
        </span>
        <span className="line-clamp-3 px-1 pb-1 font-display text-sm font-bold leading-snug [overflow-wrap:anywhere] md:text-base">
          {image.promptText}
        </span>
      </button>

      {!isFailed && (
        <button
          type="button"
          onClick={onZoom}
          aria-label={`Zoom image ${position}`}
          aria-haspopup="dialog"
          data-testid={`zoom-image-${position - 1}`}
          className="group absolute right-2 top-2 flex h-11 w-11 items-start justify-end rounded-lg p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-background/90 text-foreground transition-transform duration-150 ease-out group-active:scale-[0.96] motion-reduce:group-active:scale-100">
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      )}
    </li>
  );
}

const VotingPhase: React.FC<BasePhaseProps> = ({ gameState, handleSubmitVote }) => {
  const { images, round, myVote } = gameState;
  const question = round?.question || "Vote for your favorite";
  const votableImages = images.filter(isValidVotableImage);
  const reveal = useRevealSequence({
    count: votableImages.length,
    phaseEndTime: round?.phaseEndTime,
    disabled: myVote !== undefined,
  });

  const [acceptsTaps, setAcceptsTaps] = useState(!reveal.isRevealing);
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const zoomedImage = images.find((image) => image._id === zoomedId);
  const selectedId = pendingId ?? failedId ?? myVote;
  const latestVoteRef = useRef(0);

  useEffect(() => {
    if (reveal.isRevealing) return;
    const timer = setTimeout(() => setAcceptsTaps(true), STRAY_TAP_GUARD_MS);
    return () => clearTimeout(timer);
  }, [reveal.isRevealing]);

  const vote = async (imageId: string) => {
    if (selectedId === imageId && failedId !== imageId) return;
    playGameSfx("pop");
    triggerWebHaptic(ImpactStyle.Medium);
    setFailedId(null);
    setPendingId(imageId);
    const attempt = ++latestVoteRef.current;
    try {
      await handleSubmitVote?.(imageId);
    } catch {
      if (attempt === latestVoteRef.current) setFailedId(imageId);
    } finally {
      if (attempt === latestVoteRef.current) setPendingId(null);
    }
  };

  const getVoteState = (imageId: string): VoteState => {
    if (imageId !== selectedId) return "none";
    if (imageId === pendingId) return "sending";
    return imageId === failedId ? "failed" : "confirmed";
  };

  if (reveal.isRevealing) {
    return (
      <div data-testid="voting-phase">
        <RevealStage
          question={question}
          image={votableImages[reveal.index]}
          position={reveal.index + 1}
          total={votableImages.length}
          onSkip={reveal.skip}
          className="min-h-[calc(100dvh-9rem)] text-xl md:text-2xl"
          imageClassName="-mx-4 w-[min(100vw,54dvh)]"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="voting-phase">
      <GenerationErrorBanner message={round?.generationError} />

      <div className="space-y-1">
        <PhaseHeading>{question}</PhaseHeading>
        {failedId ? (
          <p className="text-sm font-semibold text-destructive">
            That vote didn't go through. Tap it again.
          </p>
        ) : myVote ? (
          <p
            className="flex items-center gap-2 text-sm font-semibold text-success"
            data-testid="vote-submitted-indicator"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            Vote in. Tap another image to change it.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Tap your favorite to vote.</p>
        )}
      </div>

      <ul
        className={cn(
          "grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4",
          !acceptsTaps && "pointer-events-none"
        )}
        data-testid="voting-grid"
      >
        {images.map((image, index) => (
          <VotingCard
            key={image._id}
            image={image}
            position={index + 1}
            voteState={getVoteState(image._id)}
            onVote={() => void vote(image._id)}
            onZoom={() => setZoomedId(image._id)}
          />
        ))}
      </ul>

      <Dialog open={zoomedImage !== undefined} onOpenChange={(open) => !open && setZoomedId(null)}>
        {zoomedImage && (
          <DialogContent
            aria-describedby={undefined}
            className="max-h-[calc(100dvh-2rem)] max-w-2xl gap-3 overflow-y-auto p-2 [&>button:last-child]:right-4 [&>button:last-child]:top-4 [&>button:last-child]:bg-background/90 [&>button:last-child]:text-foreground"
          >
            <GameImage
              src={zoomedImage.imageUrl}
              error={zoomedImage.error}
              alt={`Full size image for "${zoomedImage.promptText}"`}
              className={cn("max-h-[75dvh] w-full rounded-lg object-contain", IMAGE_OUTLINE)}
            />
            <DialogTitle className="px-3 pb-3 text-lg">
              <JoinedSentence question={question} punchline={zoomedImage.promptText} />
            </DialogTitle>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export default VotingPhase;
