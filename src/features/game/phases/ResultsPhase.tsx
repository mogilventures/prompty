import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Crown, Download, Share2, Twitter, Facebook, Trophy, Star, Sparkles, ArrowUp, ImageDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { GameImage } from "@/components/game/GameImage";
import { GenerationErrorBanner } from "@/components/game/GenerationErrorBanner";
import { Button } from "@/components/ui/8bit/button";
import { Card } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { 
  GentlePulse, 
  PointAddition, 
  GlowEffect,
  CardShadow 
} from "@/components/interactions/MicroInteractions";
import {
  canNativeShareFiles,
  downloadWinnerCard,
  shareWinnerCard,
} from "@/lib/recapCard";
import {
  CONFETTI_COLORS,
  WINNER_MESSAGES,
  type BasePhaseProps,
  type Player,
} from "@/features/game/types";
import { GAME_CONFIG as SCORING } from "../../../../convex/lib/constants";

const CONFETTI_PARTICLES = Array.from({ length: 25 }, (_, id) => ({
  id,
  color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
  x: Math.random() * 100,
  delay: Math.random() * 3,
}));

function formatVotes(count: number) {
  return `${count} ${count === 1 ? "vote" : "votes"}`;
}

const Confetti: React.FC = () => {
  return (
    <div className="fixed inset-0 pointer-events-none z-10">
      {CONFETTI_PARTICLES.map((particle) => (
        <motion.div
          key={particle.id}
          className="absolute w-2 h-2 rounded-full"
          style={{
            backgroundColor: particle.color,
            left: `${particle.x}%`,
            top: "-10px",
            willChange: "transform, opacity",
          }}
          animate={{
            y: ["0vh", "100vh"],
            rotate: [0, 360],
            opacity: [1, 0],
          }}
          transition={{
            duration: 3,
            delay: particle.delay,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
};

const ResultsPhase: React.FC<BasePhaseProps> = ({
  gameState,
  timeRemaining,
}) => {
  const { players, images, round } = gameState;
  const currentQuestion = round?.question || "Round Results";
  const [showConfetti, setShowConfetti] = useState(true);
  const [winnerMessage] = useState(WINNER_MESSAGES[Math.floor(Math.random() * WINNER_MESSAGES.length)]);
  const [showScoreAnimations, setShowScoreAnimations] = useState(false);
  const [isExportingCard, setIsExportingCard] = useState(false);
  
  const winningImages = images.filter((img) => img.isWinner);
  const primaryWinner = winningImages[0];
  const canShareRecapCard = canNativeShareFiles();
  const pointsPerWinner =
    winningImages.length > 0
      ? Math.floor(SCORING.POINTS_PER_WIN / winningImages.length)
      : 0;
  const isFinalRound =
    (gameState.room.currentRound ?? 1) >= gameState.room.totalRounds;

  useEffect(() => {
    const confettiTimer = setTimeout(() => setShowConfetti(false), 4000);
    const scoreTimer = setTimeout(() => setShowScoreAnimations(true), 2000);
    return () => {
      clearTimeout(confettiTimer);
      clearTimeout(scoreTimer);
    };
  }, []);

  const handleDownload = async (imageUrl: string) => {
    if (!imageUrl) return;
    
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `winning-image-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Download failed:', error);
    }
  };

  const handleShare = (platform: 'twitter' | 'facebook') => {
    const text = `Check out this winning AI-generated image! ${winnerMessage}`;
    const url = window.location.href;
    
    if (platform === 'twitter') {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`);
    } else {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(text)}`);
    }
  };

  const getRoundPoints = (player: Player) => {
    if (winningImages.length === 0) return 0;
    const wonImages = winningImages.filter(
      (img) => img.authorPlayerId === player._id
    ).length;
    return wonImages * pointsPerWinner + (player.hasVoted ? SCORING.POINTS_PER_VOTE : 0);
  };

  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  const buildWinnerCardInput = () => {
    if (!primaryWinner) return null;
    const winnerName =
      winningImages.length > 1
        ? `${winningImages.length}-Way Tie`
        : primaryWinner.authorName ?? "Round Winner";

    return {
      roundNumber: gameState.room.currentRound ?? 1,
      question: currentQuestion,
      promptText: primaryWinner.promptText,
      winnerName,
      winnerIsBot:
        winningImages.length === 1 ? Boolean(primaryWinner.authorIsBot) : false,
      voteCount: primaryWinner.voteCount,
      imageUrl: primaryWinner.imageUrl,
      isTie: winningImages.length > 1,
      tiedCount: winningImages.length,
    };
  };

  const handleSaveOrShareWinnerCard = async (mode: "share" | "download") => {
    const input = buildWinnerCardInput();
    if (!input || isExportingCard) return;

    setIsExportingCard(true);
    try {
      if (mode === "share") {
        const result = await shareWinnerCard(input);
        if (result === "shared") {
          toast.success("Winner card shared!");
        } else if (result === "downloaded") {
          toast.success("1080×1080 Winner Card saved!");
        }
      } else {
        await downloadWinnerCard(input);
        toast.success("1080×1080 Winner Card saved!");
      }
    } catch (error) {
      console.error("Failed to create winner card:", error);
      toast.error("Could not generate Winner Card");
    } finally {
      setIsExportingCard(false);
    }
  };

  return (
    <div className="min-w-0 space-y-8 relative" data-testid="results-phase">
      <GenerationErrorBanner message={round?.generationError} />

      <AnimatePresence>
        {showConfetti && primaryWinner && <Confetti />}
      </AnimatePresence>

      <div className="text-center space-y-4">
        <GentlePulse>
          <motion.h2
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-2xl md:text-3xl font-display tracking-wide flex items-center justify-center gap-3"
          >
            <Trophy className="w-8 h-8 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0">Round Results!</span>
            <Trophy className="w-8 h-8 shrink-0 text-primary" aria-hidden="true" />
          </motion.h2>
        </GentlePulse>

        {!primaryWinner && (
          <div className="space-y-1" data-testid="no-votes-state">
            <p className="text-lg font-medium">No votes this round</p>
            <p className="text-sm text-muted-foreground">
              Nobody takes the crown, so scores stay the same.
            </p>
          </div>
        )}

        {primaryWinner && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="space-y-2"
          >
            <p className="text-lg font-medium">
              🎉 Winner{winningImages.length > 1 ? 's' : ''} this round! 🎉
            </p>
            {winningImages.length > 1 ? (
              <p className="text-sm text-muted-foreground">
                {winningImages.length} images tied with {formatVotes(primaryWinner.voteCount)} each!
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Won with {formatVotes(primaryWinner.voteCount)}!
              </p>
            )}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1 }}
              className="text-xl font-display text-primary"
            >
              {winnerMessage}
            </motion.p>
          </motion.div>
        )}
      </div>

      {primaryWinner && (
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3 }}
          className="relative"
        >
          <CardShadow>
            <Card className="p-4 sm:p-6 bg-gradient-to-br from-primary/10 to-primary/5 border-primary">
              <div className="flex flex-col lg:flex-row gap-6 items-center">
                <div className="relative w-full max-w-64 shrink-0">
                  <GlowEffect isGlowing={true}>
                    <GentlePulse>
                      <motion.div
                        data-testid="winner-image"
                        className="relative aspect-square w-full max-w-64 border-4 border-primary rounded-none overflow-hidden"
                        animate={{
                          boxShadow: [
                            "0 0 20px rgba(255, 215, 0, 0.5)",
                            "0 0 40px rgba(255, 215, 0, 0.8)",
                            "0 0 20px rgba(255, 215, 0, 0.5)"
                          ]
                        }}
                        transition={{ duration: 2, repeat: Infinity }}
                      >
                        <GameImage
                          src={primaryWinner.imageUrl}
                          error={primaryWinner.error}
                          alt="Winning submission"
                          crossOrigin="anonymous"
                          className="w-full h-full object-cover"
                        />

                        <div className="absolute bottom-2 right-2 bg-primary text-primary-foreground px-2 py-1 text-sm font-bold rounded-none">
                          {formatVotes(primaryWinner.voteCount)}
                        </div>
                      </motion.div>
                    </GentlePulse>
                  </GlowEffect>

                  <div className="absolute -top-3 -right-3">
                    <motion.div
                      animate={{ rotate: [0, 10, -10, 0] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="w-8 h-8 bg-primary rounded-full flex items-center justify-center"
                    >
                      <Crown className="w-5 h-5 text-primary-foreground" />
                    </motion.div>
                  </div>

                  <PointAddition
                    points={pointsPerWinner}
                    isVisible={showScoreAnimations}
                    className="absolute inset-x-0 mx-auto top-2 w-fit border-2 border-primary bg-background px-2"
                  />
                </div>

              <div className="min-w-0 w-full flex-1 space-y-4 text-center lg:text-left">
                <div>
                  <h3 className="text-xl font-display mb-2">Winning Prompt:</h3>
                  <p
                    data-testid="winner-prompt"
                    className="[overflow-wrap:anywhere] text-lg italic bg-muted/50 p-4 rounded-none border-l-4 border-primary"
                  >
                    "{primaryWinner.promptText}"
                  </p>
                  {primaryWinner.authorName && (
                    <div className="mt-2 inline-flex max-w-full items-center gap-2 text-sm text-muted-foreground">
                      <span className="min-w-0 [overflow-wrap:anywhere]">by {primaryWinner.authorName}</span>
                      {primaryWinner.authorIsBot && (
                        <Badge
                          variant="outline"
                          className="shrink-0 rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                        >
                          <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                          BOT · GREMLIN
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
                  <Button
                    onClick={() =>
                      handleSaveOrShareWinnerCard(canShareRecapCard ? "share" : "download")
                    }
                    variant="default"
                    size="sm"
                    disabled={isExportingCard}
                    className="flex items-center gap-2 border-primary bg-primary text-primary-foreground"
                    data-testid="save-share-winner-card"
                  >
                    {isExportingCard ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : canShareRecapCard ? (
                      <Share2 className="w-4 h-4" />
                    ) : (
                      <ImageDown className="w-4 h-4" />
                    )}
                    {isExportingCard
                      ? "Rendering Card..."
                      : canShareRecapCard
                        ? "Share Winner Card"
                        : "Save Winner Card"}
                  </Button>
                  {canShareRecapCard && (
                    <Button
                      onClick={() => handleSaveOrShareWinnerCard("download")}
                      variant="outline"
                      size="sm"
                      disabled={isExportingCard}
                      className="flex items-center gap-2"
                      data-testid="download-winner-card"
                    >
                      <ImageDown className="w-4 h-4" />
                      Save PNG
                    </Button>
                  )}
                  <Button
                    onClick={() => handleDownload(primaryWinner.imageUrl)}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Raw Image
                  </Button>
                  <Button
                    onClick={() => handleShare('twitter')}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                  >
                    <Twitter className="w-4 h-4" />
                    Share
                  </Button>
                  <Button
                    onClick={() => handleShare('facebook')}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                  >
                    <Facebook className="w-4 h-4" />
                    Share
                  </Button>
                </div>
              </div>
            </div>
          </Card>
          </CardShadow>
        </motion.div>
      )}

      <div className="space-y-4">
        <h3 className="text-lg font-display text-center">All Submissions</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {images.map((image) => (
            <motion.div
              key={image._id}
              className="relative min-w-0"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.02 }}
            >
              <Card className={`overflow-hidden ${image.isWinner ? 'border-primary' : ''}`}>
                <div className="aspect-square relative">
                  <GameImage
                    src={image.imageUrl}
                    error={image.error}
                    alt={`Image for "${image.promptText}"`}
                    className="w-full h-full object-cover"
                  />
                  
                  {image.isWinner && (
                    <div className="absolute top-2 right-2">
                      <Crown className="w-6 h-6 text-primary" />
                    </div>
                  )}
                  
                  <div className="absolute bottom-2 right-2 bg-background/90 border border-foreground px-2 py-1 text-xs font-bold rounded-none">
                    {formatVotes(image.voteCount)}
                  </div>
                  
                </div>
                <div className="space-y-1 p-3 text-sm">
                  <p className="font-medium leading-snug [overflow-wrap:anywhere]">
                    “{image.promptText}”
                  </p>
                  {image.authorName && (
                    <p className="truncate text-muted-foreground">by {image.authorName}</p>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.2 }}
      >
        <CardShadow>
          <Card className="p-6" data-testid="scoreboard">
            <h3 className="text-lg font-display mb-4 text-center">Updated Scoreboard</h3>
            <div className="space-y-2">
              {sortedPlayers.map((player, index) => {
                const roundPoints = getRoundPoints(player);
                const playerHasWonImage = winningImages.some(
                  (img) => img.authorPlayerId === player._id
                );
                
                return (
                  <motion.div
                    key={player._id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 1.4 + index * 0.1 }}
                    className={`flex min-w-0 items-center justify-between gap-3 p-3 bg-muted/30 rounded-none border border-border ${
                      playerHasWonImage ? 'bg-primary/10 border-primary' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        {index === 0 && <Trophy className="w-5 h-5 shrink-0 text-primary" />}
                        {index === 1 && <Star className="w-4 h-4 shrink-0 text-muted-foreground" />}
                        {index === 2 && <Sparkles className="w-4 h-4 shrink-0 text-muted-foreground" />}
                        <span className="truncate font-medium">{player.displayName}</span>
                        {player.isBot && (
                          <Badge
                            variant="outline"
                            className="shrink-0 rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                            BOT
                          </Badge>
                        )}
                        {playerHasWonImage && (
                          <Crown
                            className="w-4 h-4 shrink-0 text-primary"
                            role="img"
                            aria-label="Round winner"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <AnimatePresence>
                        {showScoreAnimations && roundPoints > 0 && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.5, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center gap-1 text-success text-sm font-medium"
                          >
                            <ArrowUp className="w-3 h-3" />
                            +{roundPoints}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div className="text-right">
                        <motion.div 
                          className="text-lg font-bold"
                          animate={playerHasWonImage && showScoreAnimations ? { 
                            scale: [1, 1.2, 1],
                            color: ["hsl(var(--foreground))", "hsl(var(--primary))", "hsl(var(--foreground))"]
                          } : {}}
                          transition={{ duration: 0.6, delay: 2 }}
                        >
                          {player.score}
                        </motion.div>
                        <div className="text-xs text-muted-foreground">points</div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </Card>
        </CardShadow>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2 }}
        className="text-center space-y-4"
      >
        <div className="flex items-center justify-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          <span className="text-lg font-medium">{isFinalRound ? "Final results in" : "Next round starting in"}</span>
          <Sparkles className="w-5 h-5 text-primary" />
        </div>
        <motion.div
          className="w-fit mx-auto text-4xl font-display font-bold text-primary"
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ duration: 1, repeat: Infinity }}
        >
          {timeRemaining}s
        </motion.div>
        <p className="text-sm text-muted-foreground">
          {isFinalRound ? "Tallying the final scores!" : "Get ready for the next challenge!"}
        </p>
      </motion.div>
    </div>
  );
};

export default ResultsPhase;
