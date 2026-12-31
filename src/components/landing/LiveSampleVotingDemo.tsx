import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import CreateRoomButton from "./CreateRoomButton";
import PracticeButton from "./PracticeButton";
import { SAMPLE_ROUND_STEM, tallySampleRound } from "@/lib/sampleArtwork";
import { cn } from "@/lib/utils";

const METER_TRANSITION = { duration: 0.28, ease: [0.23, 1, 0.32, 1] } as const;

const formatVotes = (votes: number) => `${votes} ${votes === 1 ? "vote" : "votes"}`;

export const LiveSampleVotingDemo = () => {
  const reduceMotion = useReducedMotion();
  const [votedId, setVotedId] = useState<string | null>(null);
  const hasVoted = votedId !== null;
  const { entries, verdict } = tallySampleRound(votedId);

  return (
    <section id="live-demo" aria-labelledby="live-demo-heading">
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-5 px-5 pb-8 pt-14 sm:px-8 md:grid-cols-12 md:items-end md:pb-10 md:pt-20">
        <div className="md:col-span-5">
          <h2
            id="live-demo-heading"
            className="font-editorial text-[clamp(2rem,4vw,2.75rem)] font-extrabold leading-none tracking-[-0.025em]"
          >
            Pick one.
          </h2>
          <p className="mt-3 text-muted-foreground">Sample round. Nothing is at stake.</p>
        </div>
        <p className="text-xl font-medium leading-snug md:col-span-7 md:text-right md:text-2xl">
          {SAMPLE_ROUND_STEM}{" "}
          <span aria-hidden="true" className="whitespace-nowrap">
            ________
          </span>
          <span className="sr-only">blank</span>
        </p>
      </div>

      <div
        role="group"
        aria-label="Sample round entries"
        className="grid grid-cols-2 gap-px border-y border-border bg-border lg:grid-cols-4"
      >
        {entries.map((entry) => {
          const isVoted = entry.id === votedId;
          const outcome = [isVoted && "Your vote", entry.isWinner && "Winner"]
            .filter(Boolean)
            .join(" · ");

          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setVotedId(entry.id)}
              aria-pressed={isVoted}
              data-testid={`demo-card-${entry.id}`}
              className="group flex flex-col bg-background text-left transition-[background-color] duration-150 ease-out hover:bg-muted active:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-ring"
            >
              <img
                src={entry.src}
                alt={entry.alt}
                width={1024}
                height={1024}
                loading="lazy"
                decoding="async"
                className="aspect-square w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
              />
              <span className="flex w-full flex-1 flex-col justify-between gap-4 px-3.5 pb-5 pt-4 sm:px-5">
                <span className="text-[15px] font-medium leading-snug sm:text-base">
                  {entry.ending}
                </span>
                <span className="flex min-h-[4.75rem] flex-col justify-end text-sm">
                  {hasVoted ? (
                    <>
                      <span className="min-h-5 font-semibold text-primary">{outcome}</span>
                      <span className="mt-1 flex flex-wrap justify-between gap-x-3 tabular-nums">
                        <span className="font-semibold">{entry.authorName}</span>
                        <span className="flex gap-2">
                          <span className="text-muted-foreground">{formatVotes(entry.votes)}</span>
                          <span className="font-semibold">{Math.round(entry.share * 100)}%</span>
                        </span>
                      </span>
                      <span className="mt-2 block h-1 overflow-hidden bg-foreground/15">
                        <motion.span
                          initial={reduceMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: entry.share }}
                          transition={reduceMotion ? { duration: 0 } : METER_TRANSITION}
                          className={cn(
                            "block h-full origin-left",
                            isVoted ? "bg-primary" : "bg-foreground"
                          )}
                        />
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground underline-offset-4 group-hover:text-foreground group-hover:underline">
                      Vote
                    </span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        className={cn(
          "mx-auto flex max-w-6xl flex-col justify-between gap-x-8 gap-y-4 px-5 sm:px-8 md:flex-row md:items-center",
          hasVoted && "py-6"
        )}
      >
        <p role="status" className="text-lg font-medium" data-testid="demo-verdict">
          {hasVoted && verdict}
        </p>
        {hasVoted && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="w-full text-lg font-medium sm:w-auto">Your turn.</p>
            <CreateRoomButton
              surface="live_demo"
              className="bg-foreground text-background shadow-none hover:bg-foreground/90 hover:brightness-100 active:enabled:shadow-none"
            />
            <PracticeButton data-testid="demo-play-solo-cta" className="text-foreground" />
          </div>
        )}
      </div>
    </section>
  );
};

export default LiveSampleVotingDemo;
