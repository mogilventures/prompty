import React, { useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Bot,
  Crown,
  Loader2,
  RotateCcw,
  Sparkles,
  Users,
  Vote,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { useInstantHostRoom } from "@/hooks/useHostIntent";
import { SAMPLE_ARTWORK, SAMPLE_ROUND_PROMPT } from "@/lib/sampleArtwork";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const LiveSampleVotingDemo: React.FC = () => {
  const reduceMotion = useReducedMotion() ?? false;
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("live_demo");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const hasVoted = selectedCardId !== null;

  const tally = useMemo(() => {
    const entries = SAMPLE_ARTWORK.map((card) => ({
      ...card,
      votes: card.baseVotes + (selectedCardId === card.id ? 1 : 0),
    }));
    const totalVotes = entries.reduce((sum, entry) => sum + entry.votes, 0);
    const maxVotes = entries.reduce(
      (max, entry) => Math.max(max, entry.votes),
      0
    );
    return {
      entries: entries.map((entry) => ({
        ...entry,
        percent:
          totalVotes > 0 ? Math.round((entry.votes / totalVotes) * 100) : 0,
        isWinner: entry.votes === maxVotes,
      })),
      totalVotes,
    };
  }, [selectedCardId]);

  const selectedEntry = tally.entries.find(
    (entry) => entry.id === selectedCardId
  );

  return (
    <section
      id="live-demo"
      aria-labelledby="live-demo-heading"
      className="relative py-14 md:py-20 border-y border-border/70 bg-background"
    >
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center max-w-3xl mx-auto mb-8">
          <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 mb-3 bg-highlight text-xs font-semibold text-highlight-foreground">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Sample Party Round · Zero Signup
          </div>
          <h2
            id="live-demo-heading"
            className="font-display text-2xl sm:text-3xl md:text-4xl leading-snug"
          >
            Pick the funniest creation
          </h2>
          <p className="mt-2 text-base md:text-lg text-muted-foreground">
            Tap your favorite below to see how a Prompty voting round plays out.
          </p>
        </div>

        <Card className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 mb-5 border-b border-border">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Prompt Card
              </p>
              <p className="font-display text-xl sm:text-2xl mt-1">
                “{SAMPLE_ROUND_PROMPT}”
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hasVoted ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedCardId(null)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Vote Again
                </Button>
              ) : (
                <Badge variant="secondary" className="px-3 py-1">
                  <Vote className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Tap a card to vote
                </Badge>
              )}
            </div>
          </div>

          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
            role="group"
            aria-label="Sample round entries"
          >
            {tally.entries.map((card) => {
              const isSelected = selectedCardId === card.id;
              const isCrowdWinnerOnly = hasVoted && card.isWinner && !isSelected;

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardId(card.id)}
                  aria-pressed={isSelected}
                  data-testid={`demo-card-${card.id}`}
                  className={cn(
                    "group text-left flex flex-col rounded-2xl border-2 bg-background p-2 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.96] transition-[transform,border-color,background-color] duration-150 ease-out",
                    isSelected
                      ? "border-primary bg-primary/5"
                      : isCrowdWinnerOnly
                        ? "border-highlight bg-highlight/5"
                        : "border-border hover:border-primary/70"
                  )}
                >
                  <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-muted">
                    <img
                      src={card.src}
                      alt={card.alt}
                      width={512}
                      height={512}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                    />
                    {hasVoted && card.isWinner && (
                      <div className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-highlight text-highlight-foreground text-[11px] font-bold shadow-sm">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        WINNER
                      </div>
                    )}
                    {isSelected && (
                      <div className="absolute top-1.5 right-1.5 rounded-full px-2 py-0.5 bg-primary text-primary-foreground text-[11px] font-bold shadow-sm">
                        YOUR PICK
                      </div>
                    )}
                  </div>

                  <div className="px-1.5 pt-2.5 pb-1 flex flex-col flex-1 justify-between gap-2.5">
                    <p className="text-xs sm:text-sm font-medium leading-snug text-foreground">
                      “{card.caption}”
                    </p>

                    <div className="space-y-1.5 pt-2 border-t border-border/70">
                      {hasVoted ? (
                        <>
                          <div className="flex items-center justify-between gap-1.5 text-xs">
                            <span className="inline-flex items-center gap-1 font-medium min-w-0 text-muted-foreground">
                              <span className="truncate">{card.authorName}</span>
                              {card.isBot && (
                                <Badge
                                  variant="outline"
                                  className="gap-0.5 px-1.5 py-0 text-[10px] leading-4 shrink-0 border-warning/60 bg-warning/20 text-foreground"
                                >
                                  <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                                  BOT
                                </Badge>
                              )}
                            </span>
                            <span className="font-bold tabular-nums text-foreground shrink-0">
                              {card.percent}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                            <motion.div
                              initial={reduceMotion ? false : { width: 0 }}
                              animate={{ width: `${card.percent}%` }}
                              transition={{ duration: 0.28, ease: EASE_OUT }}
                              className={cn(
                                "h-full rounded-full",
                                isSelected
                                  ? "bg-primary"
                                  : isCrowdWinnerOnly
                                    ? "bg-highlight"
                                    : "bg-muted-foreground/45"
                              )}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 min-w-0">
                            <span className="truncate">{card.authorName}</span>
                            {card.isBot && (
                              <Badge
                                variant="outline"
                                className="gap-0.5 px-1.5 py-0 text-[10px] leading-4 shrink-0 border-warning/60 bg-warning/20 text-foreground"
                              >
                                <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                                BOT
                              </Badge>
                            )}
                          </span>
                          <span className="font-semibold text-primary group-hover:underline shrink-0">
                            Vote →
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <AnimatePresence initial={false}>
            {hasVoted && selectedEntry && (
              <motion.div
                key="demo-result-banner"
                initial={
                  reduceMotion
                    ? undefined
                    : { opacity: 0, y: 8, scale: 0.98 }
                }
                animate={
                  reduceMotion
                    ? undefined
                    : { opacity: 1, y: 0, scale: 1 }
                }
                exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="mt-5 rounded-xl p-4 sm:p-5 border border-primary/50 bg-primary/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                role="status"
              >
                <div>
                  <p className="font-display text-base sm:text-lg text-foreground">
                    {selectedEntry.isWinner
                      ? "Crowd favorite! You spotted the winning chaos."
                      : `Bold pick! You backed ${selectedEntry.authorName} (${selectedEntry.percent}% of ${tally.totalVotes} sample votes).`}
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Now write your own unhinged prompt and see if your art wins the room.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full md:w-auto">
                  <Button
                    onClick={() => void startSoloGame()}
                    disabled={isStartingSolo}
                    data-testid="demo-play-solo-cta"
                    className="flex-1 md:flex-none"
                  >
                    {isStartingSolo ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isStartingSolo ? "Starting Match..." : "Play Solo — Free"}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void startHostRoom()}
                    disabled={isCreatingRoom}
                    className="flex-1 md:flex-none"
                  >
                    {isCreatingRoom ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Users className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isCreatingRoom ? "Creating Room..." : "Host a Room"}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </div>
    </section>
  );
};

export default LiveSampleVotingDemo;
