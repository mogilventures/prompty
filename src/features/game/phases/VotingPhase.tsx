import React, { useState } from "react";
import { motion } from "framer-motion";
import { Check, CheckCircle, Eye, Timer } from "lucide-react";
import { Button } from "@/components/ui/8bit/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { GameImage } from "@/components/game/GameImage";
import { GenerationErrorBanner } from "@/components/game/GenerationErrorBanner";
import {
  RippleEffect,
  GlowEffect,
  ShakeAttention,
  CardShadow,
} from "@/components/interactions/MicroInteractions";
import { GAME_CONFIG, type BasePhaseProps, type GameImage as GameImageData } from "@/features/game/types";
import { cn } from "@/lib/utils";
import { isValidVotableImage } from "../../../../convex/lib/gameLogic";

const TIMER_RING_PATH =
  "M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831";

function getCardLabel(image: GameImageData, position: number, canVote: boolean) {
  const subject = `image ${position}: ${image.promptText}`;
  if (!isValidVotableImage(image)) return `Failed ${subject}`;
  if (canVote) return `Vote for ${subject}`;
  return image.isOwn ? `View your ${subject}` : `View ${subject}`;
}

const VotingPhase: React.FC<BasePhaseProps> = ({
  gameState,
  timeRemaining,
  handleSubmitVote,
}) => {
  const { images, round, myVote } = gameState;
  const hasVoted = !!myVote;
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [pendingVoteId, setPendingVoteId] = useState<string | null>(null);

  const lightboxImage = images.find((image) => image._id === lightboxId);
  const pendingImage = hasVoted
    ? undefined
    : images.find((image) => image._id === pendingVoteId);

  const totalTime = GAME_CONFIG.VOTING_PHASE_DURATION;
  const progress = ((totalTime - timeRemaining) / totalTime) * 100;
  const isTimeWarning = timeRemaining <= GAME_CONFIG.TIME_WARNING_THRESHOLD;

  const handleConfirmVote = () => {
    if (!pendingImage) return;
    void handleSubmitVote?.(pendingImage._id);
    setPendingVoteId(null);
  };

  return (
    <div className="min-w-0 space-y-6" data-testid="voting-phase">
      <GenerationErrorBanner message={round?.generationError} />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl md:text-2xl font-display tracking-wide [overflow-wrap:anywhere]">
            {round?.question || "Vote for your favorite"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {hasVoted ? (
              <span className="flex items-center gap-2" data-testid="vote-submitted-indicator">
                <CheckCircle className="w-4 h-4 shrink-0 text-success" aria-hidden="true" />
                Vote submitted! Waiting for results...
              </span>
            ) : (
              "Pick an image to vote for your favorite!"
            )}
          </p>
        </div>

        {!hasVoted && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-primary/10 border border-primary/20 px-4 py-2 rounded-none"
          >
            <div className="flex items-center gap-2 text-sm">
              <Eye className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="font-medium">Choose any image to vote (except your own)</span>
            </div>
          </motion.div>
        )}

        <ShakeAttention isShaking={isTimeWarning} className="shrink-0">
          <div className="relative w-16 h-16 shrink-0">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
              <path className="stroke-muted" strokeWidth="2" fill="none" d={TIMER_RING_PATH} />
              <motion.path
                className={isTimeWarning ? "stroke-destructive" : "stroke-primary"}
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
                d={TIMER_RING_PATH}
                initial={{ strokeDasharray: "0 100" }}
                animate={{ strokeDasharray: `${progress} 100` }}
                transition={{ duration: 0.5 }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <Timer
                className={cn("w-4 h-4", isTimeWarning ? "text-destructive" : "text-primary")}
                aria-hidden="true"
              />
              <span
                className={cn("text-xs font-mono", isTimeWarning && "text-destructive font-bold")}
              >
                {timeRemaining}s
              </span>
            </div>
          </div>
        </ShakeAttention>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-4 md:gap-6">
        {images.map((image, index) => {
          const isFailed = !isValidVotableImage(image);
          const canVote = !hasVoted && !image.isOwn && !isFailed;
          const isMyVote = myVote === image._id;

          return (
            <motion.div
              key={image._id}
              data-testid={`image-card-${index}`}
              className="relative group min-w-0"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.1 }}
            >
              <RippleEffect className={isFailed ? "cursor-not-allowed" : undefined}>
                <GlowEffect isGlowing={isMyVote}>
                  <CardShadow>
                    <motion.button
                      type="button"
                      disabled={isFailed}
                      aria-label={getCardLabel(image, index + 1, canVote)}
                      aria-haspopup="dialog"
                      className={cn(
                        "relative block w-full aspect-square overflow-hidden border-2 rounded-none focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-primary disabled:cursor-not-allowed",
                        isMyVote
                          ? "border-primary shadow-lg"
                          : image.isOwn
                            ? "border-muted opacity-50"
                            : isFailed
                              ? "border-muted"
                              : "border-foreground hover:border-primary"
                      )}
                      whileHover={isFailed ? undefined : { scale: canVote ? 1.02 : 1.01 }}
                      whileTap={isFailed ? undefined : { scale: 0.98 }}
                      onClick={() =>
                        canVote ? setPendingVoteId(image._id) : setLightboxId(image._id)
                      }
                    >
                      <GameImage
                        src={image.imageUrl}
                        error={image.error}
                        alt={`Generated image for "${image.promptText}"`}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />

                      <span className="absolute top-2 left-2 bg-background/90 border border-foreground px-2 py-1 text-xs font-medium max-w-[80%] truncate">
                        {image.promptText}
                      </span>

                      {image.isOwn && (
                        <span
                          data-testid="own-image-indicator"
                          className="absolute bottom-2 left-2 bg-muted text-foreground px-2 py-1 text-xs"
                        >
                          Your Image
                        </span>
                      )}

                      {canVote && (
                        <span className="absolute inset-0 bg-background/80 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                          <Eye className="w-6 h-6 text-foreground" aria-hidden="true" />
                          <span className="text-sm font-medium">Click to vote</span>
                        </span>
                      )}

                      {isMyVote && (
                        <span className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                          <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: [0, 1.2, 1] }}
                            className="w-16 h-16 bg-primary rounded-full flex items-center justify-center"
                          >
                            <Check className="w-8 h-8 text-primary-foreground" aria-hidden="true" />
                          </motion.span>
                        </span>
                      )}
                    </motion.button>
                  </CardShadow>
                </GlowEffect>
              </RippleEffect>

              <div
                className="absolute -bottom-1 -right-1 w-6 h-6 bg-foreground text-background rounded-full flex items-center justify-center text-xs font-mono"
                aria-hidden="true"
              >
                {index + 1}
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="text-center text-sm text-muted-foreground">
        {hasVoted
          ? "Great! You've submitted your vote. Waiting for others to finish voting."
          : "Choose any image to vote for your favorite (you cannot vote for your own image)."}
      </p>

      <Dialog open={!!lightboxImage} onOpenChange={(open) => !open && setLightboxId(null)}>
        {lightboxImage && (
          <DialogContent
            aria-describedby={undefined}
            className="block w-[calc(100vw-2rem)] max-w-3xl border-2 border-foreground bg-card p-0 rounded-none sm:rounded-none [&>button:last-child]:bg-background [&>button:last-child]:p-1 [&>button:last-child]:opacity-100"
          >
            <GameImage
              src={lightboxImage.imageUrl}
              error={lightboxImage.error}
              alt={`Full size image for "${lightboxImage.promptText}"`}
              className="max-h-[85vh] w-full object-contain"
            />
            <div className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] break-words bg-background/90 border border-foreground px-3 py-2">
              <DialogTitle className="text-sm font-medium leading-snug tracking-normal">
                {lightboxImage.promptText}
              </DialogTitle>
              {lightboxImage.isOwn && <p className="text-xs text-muted-foreground">Your image</p>}
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!pendingImage} onOpenChange={(open) => !open && setPendingVoteId(null)}>
        {pendingImage && (
          <DialogContent className="w-[calc(100vw-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto border-2 border-foreground bg-card text-center rounded-none sm:rounded-none">
            <DialogTitle className="text-lg font-display leading-snug px-6">
              Confirm Your Vote
            </DialogTitle>
            <DialogDescription>Are you sure you want to vote for this image?</DialogDescription>
            <div className="aspect-square w-full max-w-64 mx-auto border-2 border-foreground overflow-hidden">
              <GameImage
                src={pendingImage.imageUrl}
                error={pendingImage.error}
                alt={`Selected image for "${pendingImage.promptText}"`}
                className="w-full h-full object-cover"
              />
            </div>
            <p className="min-w-0 text-sm [overflow-wrap:anywhere]">“{pendingImage.promptText}”</p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => setPendingVoteId(null)}
                data-testid="vote-cancel-button"
                className="w-full"
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmVote}
                data-testid="vote-confirm-button"
                className="w-full"
              >
                Vote
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export default VotingPhase;
