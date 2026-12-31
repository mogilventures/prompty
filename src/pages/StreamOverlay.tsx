import { useEffect, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Crown } from "lucide-react";
import { useDisplayRoom, type DisplayState } from "@/hooks/useDisplayRoom";
import { readStreamerRef } from "@/lib/streamerRef";
import { GameImage } from "@/components/game/GameImage";
import { cn } from "@/lib/utils";

type Round = NonNullable<DisplayState["round"]>;

const PANEL = "rounded-2xl bg-black/80 p-[1.5vmin]";
const IMAGE = "rounded-lg object-cover outline outline-1 -outline-offset-1 outline-[oklch(1_0_0/0.1)]";
const MAX_WINNER_CARDS = 4;

function PopIn({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
      className={cn(PANEL, className)}
    >
      {children}
    </motion.div>
  );
}

function VotingStrip({ images }: { images: Round["images"] }) {
  return (
    <PopIn key="voting" className="flex flex-wrap items-end gap-[1.5vmin]">
      {images.map((image, index) => (
        <figure key={image._id} className="w-[13vmin]">
          <GameImage compact src={image.imageUrl} error={image.error} alt={image.promptText} className={cn(IMAGE, "aspect-square w-full")} />
          <figcaption className="text-center text-[2.5vmin] tabular-nums">{index + 1}</figcaption>
        </figure>
      ))}
    </PopIn>
  );
}

function WinnerPopIn({ round }: { round: Round }) {
  const winners = round.images.filter((image) => image.isWinner);
  const roast = round.roastLines?.find((entry) => entry.kind === "winner")?.line;
  if (winners.length === 0 && !roast) return null;

  return (
    <PopIn key="winner" className="flex max-w-[70vw] flex-col gap-[1vmin]">
      <div className={cn("grid gap-[1.5vmin]", winners.length > 1 && "grid-cols-2")}>
        {winners.slice(0, MAX_WINNER_CARDS).map((winner) => (
          <div key={winner._id} data-testid="overlay-winner" className="flex min-w-0 items-center gap-[1.5vmin]">
            <GameImage
              compact
              src={winner.imageUrl}
              error={winner.error}
              alt={winner.promptText}
              className={cn(IMAGE, "h-[16vmin] w-[16vmin] shrink-0")}
            />
            <div className="min-w-0">
              <p className="flex items-center gap-[1vmin] text-[3.2vmin] leading-tight text-highlight">
                <Crown className="h-[1em] w-[1em] shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="truncate">{winner.authorName}</span>
              </p>
              <p className="line-clamp-2 break-words text-[2.3vmin] leading-tight">“{winner.promptText}”</p>
              <p className="text-[2vmin] tabular-nums text-white/70">{winner.voteCount} {winner.voteCount === 1 ? "vote" : "votes"}</p>
            </div>
          </div>
        ))}
      </div>
      {winners.length > MAX_WINNER_CARDS && (
        <p className="self-start rounded-full bg-white/15 px-[1.5vmin] text-[2.4vmin] text-highlight">
          +{winners.length - MAX_WINNER_CARDS} more winners
        </p>
      )}
      {roast && <p className="shrink-0 text-pretty break-words text-[2.6vmin] leading-tight">{roast}</p>}
    </PopIn>
  );
}

function FinalStandings({ players }: { players: DisplayState["players"] }) {
  const top = [...players].sort((a, b) => b.score - a.score).slice(0, 3);
  return (
    <PopIn key="final" className="min-w-[35vmin]">
      <p className="text-[2.5vmin] uppercase tracking-[0.18em] text-highlight">Final podium</p>
      <ol className="text-[3vmin] tabular-nums">
        {top.map((player) => (
          <li key={player._id} className="flex justify-between gap-[3vmin]">
            <span className="truncate">{player.displayName}</span>
            <span>{player.score}</span>
          </li>
        ))}
      </ol>
    </PopIn>
  );
}

function bottomPanel(state: DisplayState) {
  if (state.status === "finished") return <FinalStandings players={state.players} />;
  const { round } = state;
  if (!round) return null;
  if (round.status === "voting") return <VotingStrip images={round.images} />;
  if (round.status === "results" || round.status === "complete") {
    return <WinnerPopIn round={round} />;
  }
  return null;
}

function headline(state: DisplayState) {
  if (state.status === "waiting") {
    const count = state.players.filter((player) => player.connected).length;
    return `Join the game! ${count} in the lobby`;
  }
  if (state.status === "finished") return "That's the game!";
  return state.round?.question ?? "Get ready…";
}

export default function StreamOverlay() {
  const { state, secondsLeft } = useDisplayRoom();
  const [searchParams] = useSearchParams();
  const ref = readStreamerRef(searchParams.toString());

  useEffect(() => {
    document.documentElement.classList.add("stream-overlay");
    return () => document.documentElement.classList.remove("stream-overlay");
  }, []);

  if (state === undefined) return null;

  if (state === null) {
    return (
      <main className="bg-transparent p-[5vmin] text-white">
        <p className={cn(PANEL, "inline-block text-[3vmin]")}>Invalid overlay link</p>
      </main>
    );
  }

  const joinText = `${window.location.host}${state.joinPath}${ref ? `?ref=${ref}` : ""}`;
  const timed = state.status === "playing" && state.round && secondsLeft > 0;

  return (
    <main className="fixed inset-0 flex flex-col justify-between bg-transparent p-[5vmin] text-white antialiased [text-shadow:none]">
      <Helmet>
        <title>Stream Overlay {state.code} — Prompty</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="flex items-start justify-between gap-[3vmin]">
        <div className={cn(PANEL, "flex max-w-[60vw] items-center gap-[2vmin]")}>
          {timed && (
            <span
              className={cn(
                "w-[3ch] shrink-0 text-center font-mono text-[5vmin] font-bold leading-none tabular-nums",
                secondsLeft <= 10 && "text-red-400"
              )}
              aria-label={`${secondsLeft} seconds left`}
            >
              {secondsLeft}
            </span>
          )}
          <p className="line-clamp-2 text-balance text-[3.2vmin] leading-tight">{headline(state)}</p>
        </div>
        <div className={cn(PANEL, "shrink-0 text-right")} data-testid="overlay-join-badge">
          <p className="font-mono text-[4.5vmin] font-bold leading-none tracking-[0.12em]">
            {state.code}
          </p>
          <p className="text-[2.2vmin] text-white/70">{joinText}</p>
        </div>
      </div>
      <div className="flex items-end">
        <AnimatePresence mode="wait">{bottomPanel(state)}</AnimatePresence>
      </div>
    </main>
  );
}
