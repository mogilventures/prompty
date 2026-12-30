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
import { Button } from "@/components/ui/8bit/button";
import { Card } from "@/components/ui/8bit/card";
import { Badge } from "@/components/ui/badge";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { useInstantHostRoom } from "@/hooks/useHostIntent";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface SampleDemoCard {
  readonly id: string;
  readonly promptText: string;
  readonly authorName: string;
  readonly isBot: boolean;
  readonly baseVotes: number;
  readonly artwork: React.ReactNode;
}

const SAMPLE_QUESTION = "The worst possible thing to bring to a first date";

const SAMPLE_CARDS: ReadonlyArray<SampleDemoCard> = [
  {
    id: "tax-collector",
    promptText:
      "A medieval tax collector demanding three goats at a candlelit bistro",
    authorName: "PixelKnight",
    isBot: false,
    baseVotes: 14,
    artwork: (
      <svg
        viewBox="0 0 320 320"
        className="h-full w-full block"
        role="img"
        aria-label="Medieval tax collector at a candlelit bistro"
      >
        <defs>
          <linearGradient id="demo-bg-1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1b1429" />
            <stop offset="100%" stopColor="#3c1f2f" />
          </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#demo-bg-1)" />
        <circle cx="248" cy="72" r="42" fill="#f59e0b" opacity="0.18" />
        <rect x="44" y="210" width="232" height="16" fill="#7c2d12" />
        <rect x="56" y="226" width="208" height="72" fill="#991b1b" />
        <rect x="148" y="160" width="24" height="50" fill="#fef3c7" />
        <polygon points="160,126 146,158 174,158" fill="#fbbf24" />
        <polygon points="160,136 152,156 168,156" fill="#fef08a" />
        <rect x="68" y="96" width="68" height="114" fill="#475569" />
        <rect x="78" y="54" width="48" height="44" fill="#fdba74" />
        <rect x="70" y="42" width="64" height="16" fill="#1e293b" />
        <rect x="90" y="70" width="6" height="6" fill="#0f172a" />
        <rect x="108" y="70" width="6" height="6" fill="#0f172a" />
        <rect x="184" y="110" width="76" height="92" fill="#fef3c7" />
        <rect x="196" y="126" width="52" height="6" fill="#92400e" />
        <rect x="196" y="140" width="42" height="6" fill="#92400e" />
        <rect x="196" y="156" width="50" height="8" fill="#b91c1c" />
        <text
          x="222"
          y="186"
          textAnchor="middle"
          fill="#78350f"
          fontSize="16"
          fontFamily="monospace"
          fontWeight="700"
        >
          3 GOATS
        </text>
      </svg>
    ),
  },
  {
    id: "raccoon-tuxedo",
    promptText:
      "An emotional support raccoon wearing a tiny tuxedo and stealing breadsticks",
    authorName: "Chaos Gremlin",
    isBot: true,
    baseVotes: 29,
    artwork: (
      <svg
        viewBox="0 0 320 320"
        className="h-full w-full block"
        role="img"
        aria-label="Raccoon wearing a tiny tuxedo with breadsticks"
      >
        <defs>
          <linearGradient id="demo-bg-2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f2922" />
            <stop offset="100%" stopColor="#132a44" />
          </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#demo-bg-2)" />
        <circle cx="160" cy="148" r="108" fill="#22d3ee" opacity="0.1" />
        <rect x="94" y="64" width="28" height="28" fill="#64748b" />
        <rect x="198" y="64" width="28" height="28" fill="#64748b" />
        <rect x="102" y="72" width="12" height="12" fill="#e2e8f0" />
        <rect x="206" y="72" width="12" height="12" fill="#e2e8f0" />
        <rect x="88" y="84" width="144" height="100" fill="#94a3b8" />
        <rect x="100" y="108" width="52" height="34" fill="#0f172a" />
        <rect x="168" y="108" width="52" height="34" fill="#0f172a" />
        <rect x="118" y="118" width="14" height="14" fill="#38bdf8" />
        <rect x="186" y="118" width="14" height="14" fill="#38bdf8" />
        <rect x="148" y="146" width="24" height="16" fill="#0f172a" />
        <rect x="96" y="184" width="128" height="104" fill="#0f172a" />
        <polygon points="160,184 128,184 160,248 192,184" fill="#f8fafc" />
        <polygon points="140,196 160,206 140,216" fill="#ef4444" />
        <polygon points="180,196 160,206 180,216" fill="#ef4444" />
        <rect x="224" y="156" width="16" height="92" fill="#f59e0b" />
        <rect x="246" y="168" width="16" height="80" fill="#fbbf24" />
        <rect x="220" y="232" width="48" height="22" fill="#fef3c7" />
      </svg>
    ),
  },
  {
    id: "synergy-whiteboard",
    promptText:
      "A rolling whiteboard featuring a Q4 synergy roadmap for our relationship",
    authorName: "Corporate Chad",
    isBot: true,
    baseVotes: 19,
    artwork: (
      <svg
        viewBox="0 0 320 320"
        className="h-full w-full block"
        role="img"
        aria-label="Whiteboard with a Q4 relationship synergy chart"
      >
        <defs>
          <linearGradient id="demo-bg-3" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#12212b" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#demo-bg-3)" />
        <rect x="44" y="48" width="232" height="172" fill="#f8fafc" />
        <rect x="44" y="48" width="232" height="172" fill="none" stroke="#94a3b8" strokeWidth="8" />
        <rect x="66" y="220" width="12" height="60" fill="#64748b" />
        <rect x="242" y="220" width="12" height="60" fill="#64748b" />
        <rect x="62" y="68" width="96" height="14" fill="#0f172a" />
        <polyline
          points="72,188 122,164 166,172 212,118 248,88"
          fill="none"
          stroke="#84cc16"
          strokeWidth="8"
        />
        <polygon points="256,82 232,84 248,104" fill="#84cc16" />
        <rect x="68" y="102" width="34" height="34" fill="#fde047" />
        <rect x="112" y="102" width="34" height="34" fill="#38bdf8" />
        <rect x="156" y="102" width="34" height="34" fill="#f472b6" />
        <text
          x="160"
          y="264"
          textAnchor="middle"
          fill="#84cc16"
          fontSize="18"
          fontFamily="monospace"
          fontWeight="700"
        >
          Q4 KPI: ROMANCE
        </text>
      </svg>
    ),
  },
  {
    id: "clipboard-diagram",
    promptText:
      "A laminated museum diagram politely explaining eye contact with beige arrows",
    authorName: "Literal Larry",
    isBot: true,
    baseVotes: 11,
    artwork: (
      <svg
        viewBox="0 0 320 320"
        className="h-full w-full block"
        role="img"
        aria-label="Laminated instructional diagram about eye contact"
      >
        <defs>
          <linearGradient id="demo-bg-4" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#26231c" />
            <stop offset="100%" stopColor="#1b2421" />
          </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#demo-bg-4)" />
        <rect x="60" y="38" width="200" height="244" fill="#e7e5e4" />
        <rect x="118" y="24" width="84" height="28" fill="#a8a29e" />
        <rect x="82" y="72" width="156" height="20" fill="#292524" />
        <circle cx="114" cy="140" r="24" fill="#ffffff" stroke="#292524" strokeWidth="6" />
        <circle cx="206" cy="140" r="24" fill="#ffffff" stroke="#292524" strokeWidth="6" />
        <circle cx="122" cy="140" r="8" fill="#292524" />
        <circle cx="198" cy="140" r="8" fill="#292524" />
        <line
          x1="142"
          y1="140"
          x2="178"
          y2="140"
          stroke="#d97706"
          strokeWidth="6"
          strokeDasharray="6 4"
        />
        <rect x="82" y="192" width="18" height="18" fill="#84cc16" />
        <rect x="112" y="196" width="124" height="10" fill="#57534e" />
        <rect x="82" y="224" width="18" height="18" fill="#84cc16" />
        <rect x="112" y="228" width="102" height="10" fill="#57534e" />
      </svg>
    ),
  },
];

export const LiveSampleVotingDemo: React.FC = () => {
  const reduceMotion = useReducedMotion() ?? false;
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("live_demo");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const hasVoted = selectedCardId !== null;

  const tally = useMemo(() => {
    const entries = SAMPLE_CARDS.map((card) => ({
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

  const handleHostClick = () => {
    void startHostRoom();
  };

  return (
    <section
      id="live-demo"
      aria-labelledby="live-demo-heading"
      className="relative py-16 md:py-24 border-y border-border/70 bg-background"
    >
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 mb-4 border-2 border-lime-700 bg-lime-100 text-xs font-mono font-semibold uppercase tracking-wider text-lime-950 dark:border-primary/60 dark:bg-primary/15 dark:text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Sample Party Round · Zero Signup
          </div>
          <h2
            id="live-demo-heading"
            className="font-display text-2xl sm:text-3xl md:text-4xl leading-snug"
          >
            Can you spot the winning chaos?
          </h2>
          <p className="mt-3 text-base md:text-lg text-muted-foreground">
            Vote on a sample party round in 5 seconds — no login, no waiting.
          </p>
        </div>

        <Card className="p-5 sm:p-7 border-2 border-foreground/80 bg-card/90">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 mb-6 border-b border-border">
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                Prompt Card · Sample Party Round
              </p>
              <p className="text-xl sm:text-2xl font-bold mt-1">
                “{SAMPLE_QUESTION}”
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hasVoted ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedCardId(null)}
                  className="active:scale-[0.96] transition-transform duration-150"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Vote Again
                </Button>
              ) : (
                <Badge
                  variant="secondary"
                  className="rounded-none font-mono text-xs px-3 py-1"
                >
                  <Vote className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Tap a card to vote
                </Badge>
              )}
            </div>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            role="group"
            aria-label="Sample round entries"
          >
            {tally.entries.map((card) => {
              const isSelected = selectedCardId === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardId(card.id)}
                  aria-pressed={isSelected}
                  data-testid={`demo-card-${card.id}`}
                  className={`group text-left flex flex-col border-2 bg-background overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.96] transition-[transform,border-color,background-color] duration-150 ${
                    isSelected
                      ? "border-primary bg-primary/5"
                      : hasVoted && card.isWinner
                        ? "border-warning/80"
                        : "border-border hover:border-primary/70"
                  }`}
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-muted">
                    <div className="h-full w-full outline outline-1 -outline-offset-1 outline-[oklch(0_0_0_/_0.1)] dark:outline-[oklch(1_0_0_/_0.1)]">
                      {card.artwork}
                    </div>
                    {hasVoted && card.isWinner && (
                      <div className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 bg-warning text-warning-foreground text-xs font-mono font-bold border border-foreground">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        WINNER
                      </div>
                    )}
                    {isSelected && (
                      <div className="absolute top-2 right-2 px-2 py-0.5 bg-lime-800 text-white border border-lime-950 dark:bg-primary dark:text-slate-950 dark:border-foreground text-xs font-mono font-bold">
                        YOUR PICK
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 flex flex-col flex-1 justify-between gap-3">
                    <p className="text-sm font-medium leading-snug">
                      “{card.promptText}”
                    </p>

                    <div className="space-y-2 pt-2 border-t border-border/70">
                      {hasVoted ? (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium truncate">
                              <span>{card.authorName}</span>
                              {card.isBot && (
                                <Badge
                                  variant="outline"
                                  className="rounded-none text-[10px] px-1.5 py-0 font-mono uppercase inline-flex items-center gap-1 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                                >
                                  <Bot className="h-2.5 w-2.5" aria-hidden="true" />
                                  BOT
                                </Badge>
                              )}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-lime-900 dark:text-primary shrink-0">
                              {card.percent}% ({card.votes})
                            </span>
                          </div>
                          <div className="h-2 w-full bg-muted overflow-hidden border border-border">
                            <motion.div
                              initial={reduceMotion ? false : { width: 0 }}
                              animate={{ width: `${card.percent}%` }}
                              transition={{ duration: 0.28, ease: EASE_OUT }}
                              className={`h-full ${
                                card.isWinner
                                  ? "bg-lime-700 dark:bg-primary"
                                  : isSelected
                                    ? "bg-accent"
                                    : "bg-muted-foreground/50"
                              }`}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="font-mono">Sample entry</span>
                          <span className="font-mono font-semibold text-lime-900 dark:text-primary group-hover:underline">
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
                className="mt-6 p-4 border-2 border-primary/50 bg-primary/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                role="status"
              >
                <div>
                  <p className="font-bold text-base">
                    {selectedEntry.isWinner
                      ? "Sample crowd favorite! You spotted the winning chaos."
                      : `Bold pick! You voted for ${selectedEntry.authorName} in this sample party round (${tally.totalVotes} sample votes).`}
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Now write your own unhinged prompt and see if you can out-meme our AI Gremlins.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Button
                    variant="default"
                    size="default"
                    onClick={() => void startSoloGame()}
                    disabled={isStartingSolo}
                    className="bg-lime-800 text-white border-lime-950 hover:bg-lime-900 dark:bg-primary dark:text-slate-950 dark:border-primary dark:hover:bg-primary/90 active:scale-[0.96] transition-transform duration-150"
                    data-testid="demo-play-solo-cta"
                  >
                    {isStartingSolo ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                    ) : (
                      <Zap className="h-4 w-4 mr-2" aria-hidden="true" />
                    )}
                    {isStartingSolo
                      ? "Summoning Gremlins..."
                      : "Play a round vs AI Gremlins"}
                  </Button>
                  <Button
                    variant="outline"
                    size="default"
                    onClick={handleHostClick}
                    disabled={isCreatingRoom}
                    className="active:scale-[0.96] transition-transform duration-150"
                  >
                    {isCreatingRoom ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                    ) : (
                      <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                    )}
                    {isCreatingRoom ? "Creating Room..." : "Host with friends"}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {!hasVoted && (
            <div className="mt-6 pt-5 border-t border-border/70 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Ready to jump right in? Try a free 2-round match against our visibly-labeled AI Gremlins.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="default"
                  size="default"
                  onClick={() => void startSoloGame()}
                  disabled={isStartingSolo}
                  className="bg-lime-800 text-white border-lime-950 hover:bg-lime-900 dark:bg-primary dark:text-slate-950 dark:border-primary dark:hover:bg-primary/90 active:scale-[0.96] transition-transform duration-150"
                >
                  {isStartingSolo ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                  ) : (
                    <Zap className="h-4 w-4 mr-2" aria-hidden="true" />
                  )}
                  {isStartingSolo
                    ? "Summoning Gremlins..."
                    : "Play a round vs AI Gremlins"}
                </Button>
                <Button
                  variant="outline"
                  size="default"
                  onClick={handleHostClick}
                  disabled={isCreatingRoom}
                  className="active:scale-[0.96] transition-transform duration-150"
                >
                  {isCreatingRoom ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                  ) : (
                    <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                  )}
                  {isCreatingRoom ? "Creating Room..." : "Host with friends"}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
};

export default LiveSampleVotingDemo;
