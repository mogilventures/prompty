import type { ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Crown, Loader2 } from "lucide-react";
import { PromptyWordmark } from "@/components/brand/PromptyWordmark";
import { GameImage } from "@/components/game/GameImage";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { RevealStage } from "@/components/game/RevealStage";
import { SoundToggle } from "@/components/game/SoundToggle";
import { WinnerConfetti } from "@/components/game/WinnerConfetti";
import { JoinQrCode } from "@/components/room/JoinQrCode";
import { RoastBubble, VoiceToggle } from "@/components/room/RoastHost";
import { useDisplayRoom, type DisplayState } from "@/hooks/useDisplayRoom";
import { useRevealSequence } from "@/hooks/useRevealSequence";
import { useVoiceHost } from "@/hooks/useVoiceHost";
import { useVotingTicks } from "@/hooks/useVotingTicks";
import { SPOTLIGHT_STEP, useWinnerSpotlight } from "@/hooks/useWinnerSpotlight";
import { IMAGE_OUTLINE } from "@/lib/imageOutline";
import { buildInviteUrl } from "@/lib/inviteUrl";
import { cn } from "@/lib/utils";
import { isValidVotableImage } from "../../convex/lib/gameLogic";

type Round = NonNullable<DisplayState["round"]>;
type Player = DisplayState["players"][number];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function joinAddress(state: DisplayState) {
  const { origin, host } = window.location;
  return { url: buildInviteUrl(origin, state.code, "qr"), text: `${host}${state.joinPath}` };
}

function rankPlayers(players: Player[]) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({
    ...player,
    rank: sorted.findIndex((other) => other.score === player.score) + 1,
  }));
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="flex h-dvh flex-col gap-[2vmin] overflow-hidden p-[3vmin] antialiased">
      {children}
    </main>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-[3vmin] text-center">
      {children}
    </div>
  );
}

function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-[1.6vmin] w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className="h-full origin-left bg-primary transition-transform duration-500 ease-out"
        style={{ transform: `scaleX(${Math.min(1, Math.max(0, value))})` }}
      />
    </div>
  );
}

function Countdown({ round, secondsLeft }: { round: Round; secondsLeft: number }) {
  const urgent = secondsLeft <= 10;
  return (
    <div className="flex w-full items-center gap-[2vmin]">
      <span
        className={cn(
          "w-[3ch] text-right font-mono text-[8vmin] font-bold leading-none tabular-nums",
          urgent && "text-destructive"
        )}
        aria-label={`${secondsLeft} seconds left`}
      >
        {secondsLeft}
      </span>
      <ProgressBar value={(secondsLeft * 1000) / round.phaseDurationMs} />
    </div>
  );
}

function PlayerPill({ player, done }: { player: Player; done?: boolean }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      className={cn(
        "flex max-w-full items-center gap-[1vmin] rounded-full border-2 px-[2.5vmin] py-[1vmin] text-[3.5vmin] leading-none",
        done ? "border-success bg-success/15" : "border-border bg-card"
      )}
    >
      {done && <Check className="h-[1em] w-[1em]" strokeWidth={2} aria-label="submitted" />}
      <span className="truncate">{player.displayName}</span>
    </motion.li>
  );
}

function PlayerPills({ players, showSubmitted }: { players: Player[]; showSubmitted?: boolean }) {
  return (
    <ul className="flex flex-wrap justify-center gap-[1.5vmin]">
      <AnimatePresence initial={false}>
        {players.map((player) => (
          <PlayerPill key={player._id} player={player} done={showSubmitted && player.hasSubmitted} />
        ))}
      </AnimatePresence>
    </ul>
  );
}

function Lobby({ state }: { state: DisplayState }) {
  const { url, text } = joinAddress(state);
  const connected = state.players.filter((player) => player.connected);

  return (
    <div className="grid h-full grid-cols-[auto_minmax(0,1fr)] items-center gap-[6vmin]">
      <div className="rounded-2xl bg-white p-[2vmin]">
        <JoinQrCode
          url={url}
          label={`QR code to join room ${state.code}`}
          className="block h-[55vmin] w-[55vmin]"
        />
      </div>
      <div className="flex min-w-0 flex-col items-center gap-[3vmin] text-center">
        <p className="text-[4vmin] leading-tight">Scan the code or go to</p>
        <p className="break-all text-[4.5vmin] leading-tight text-primary">{text}</p>
        <p
          className="font-mono text-[13vmin] font-bold leading-none tracking-[0.12em]"
          data-testid="display-room-code"
        >
          {state.code}
        </p>
        <PlayerPills players={connected} />
        <p className="text-[3vmin] text-muted-foreground">
          {connected.length < 2
            ? "Waiting for players to join…"
            : `${connected.length} players in. Host, start when ready!`}
        </p>
      </div>
    </div>
  );
}

function QuestionStage({
  state,
  round,
  secondsLeft,
}: {
  state: DisplayState;
  round: Round;
  secondsLeft: number;
}) {
  const connected = state.players.filter((player) => player.connected);
  const generating = round.status === "generating";
  const expected = generating ? round.generationExpectedCount : connected.length;
  const done = generating ? round.generationCompletedCount : round.submittedCount;

  return (
    <Centered>
      <h1 className="max-w-[90%] text-balance font-display text-[9vmin] leading-[1.05]">{round.question}</h1>
      <p className="text-[4vmin] tabular-nums text-muted-foreground">
        {generating
          ? `Painting masterpieces… ${done}/${expected}`
          : `${done}/${expected} answers in`}
      </p>
      {generating ? (
        <ProgressBar value={expected ? done / expected : 0} className="max-w-[70vw]" />
      ) : (
        <PlayerPills players={connected} showSubmitted />
      )}
      <div className="w-full max-w-[70vw]">
        <Countdown round={round} secondsLeft={secondsLeft} />
      </div>
    </Centered>
  );
}

function SquareImage({ image }: { image: Round["images"][number] }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
      <GameImage
        src={image.imageUrl}
        error={image.error}
        alt={image.promptText}
        className={cn("h-[100cqmin] w-[100cqmin] rounded-lg object-cover", IMAGE_OUTLINE)}
      />
    </div>
  );
}

function Gallery({ images }: { images: Round["images"] }) {
  const columns = images.length <= 4 ? Math.max(images.length, 1) : Math.ceil(images.length / 2);

  return (
    <ul
      className="grid min-h-0 flex-1 auto-rows-fr gap-[2vmin]"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {images.map((image, index) => (
        <motion.li
          key={image._id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: index * 0.08, ease: EASE_OUT }}
          className="flex min-h-0 flex-col gap-2 rounded-2xl bg-card p-2"
        >
          <SquareImage image={image} />
          <p className="line-clamp-3 text-center text-[2.6vmin] font-bold leading-tight">
            <span className="mr-2 text-primary">{index + 1}</span>
            {image.promptText}
          </p>
        </motion.li>
      ))}
    </ul>
  );
}

function Voting({ round, secondsLeft }: { round: Round; secondsLeft: number }) {
  const votableImages = round.images.filter(isValidVotableImage);
  const reveal = useRevealSequence({
    count: votableImages.length,
    phaseEndTime: round.phaseEndTime,
  });
  useVotingTicks(true, secondsLeft);

  return (
    <div className="flex h-full flex-col gap-[2vmin]">
      {reveal.isRevealing ? (
        <RevealStage
          question={round.question}
          image={votableImages[reveal.index]}
          position={reveal.index + 1}
          total={votableImages.length}
          onSkip={reveal.skip}
          className="min-h-0 flex-1 text-[3.6vmin]"
          imageClassName="w-[46vmin]"
        />
      ) : (
        <>
          <h1 className="line-clamp-2 text-balance text-center font-display text-[5vmin] leading-tight">
            {round.question}
          </h1>
          <Gallery images={round.images} />
        </>
      )}
      <div className="flex items-center gap-[4vmin]">
        <p className="shrink-0 text-[3.5vmin] tabular-nums">
          Vote on your phone · {Math.min(round.votedCount, round.voterCount)}/{round.voterCount}
        </p>
        <Countdown round={round} secondsLeft={secondsLeft} />
      </div>
    </div>
  );
}

function VoteBars({ images, isCounted }: { images: Round["images"]; isCounted: boolean }) {
  const ranked = [...images].sort((a, b) => (b.voteCount ?? 0) - (a.voteCount ?? 0));
  const most = Math.max(ranked[0]?.voteCount ?? 0, 1);

  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-[1vmin]">
      {ranked.map((image) => (
        <li key={image._id} className="flex max-h-[10vmin] min-h-0 flex-1 items-center gap-[1.5vmin]">
          <GameImage
            compact
            src={image.imageUrl}
            error={image.error}
            alt={image.promptText}
            className={cn("aspect-square h-full rounded-lg object-cover", IMAGE_OUTLINE)}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[2.5vmin] leading-tight">{image.promptText}</p>
            <div className="h-[1.2vmin] overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none",
                  image.isWinner ? "bg-highlight" : "bg-primary"
                )}
                style={{ transform: `scaleX(${isCounted ? (image.voteCount ?? 0) / most : 0})` }}
              />
            </div>
          </div>
          <span className="w-[2ch] text-right text-[4vmin] tabular-nums">{image.voteCount}</span>
        </li>
      ))}
    </ul>
  );
}

function Results({
  round,
  roast,
  isFinalRound,
}: {
  round: Round;
  roast: string[];
  isFinalRound: boolean;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const winners = round.images.filter((image) => image.isWinner);
  const step = useWinnerSpotlight(winners.length > 0);
  const showsWinner = step >= SPOTLIGHT_STEP.winner;
  const showsAuthor = step >= SPOTLIGHT_STEP.author;

  return (
    <div className="flex h-full flex-col gap-[2vmin]">
      {round.generationError && (
        <p role="alert" className="text-center text-[3vmin] text-destructive">
          {round.generationError}
        </p>
      )}
      <AnimatePresence initial={false}>
        {winners.length > 0 && showsAuthor && <WinnerConfetti key="confetti" />}
      </AnimatePresence>
      <h1 className="text-center font-display text-[4.5vmin] leading-tight">
        {isFinalRound ? "Final results" : "Round results"}
      </h1>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-[3vmin]">
        {winners.length === 0 ? (
          <div className="flex min-h-0 flex-col">
            <Gallery images={round.images} />
          </div>
        ) : (
          <div className="flex min-h-0 gap-[2vmin]">
            {winners.map((winner) => (
              <motion.figure
                key={winner._id}
                initial={false}
                animate={{
                  opacity: showsWinner ? 1 : 0,
                  transform: showsWinner || reduceMotion ? "scale(1)" : "scale(0.95)",
                }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-2xl border-4 border-highlight bg-card p-2"
              >
                <SquareImage image={winner} />
                <figcaption className="text-center">
                  <JoinedSentence
                    question={round.question}
                    punchline={winner.promptText}
                    className="text-[3.2vmin]"
                  />
                  <p
                    className={cn(
                      "mx-auto mt-[1vmin] flex w-fit max-w-full items-center justify-center gap-[1vmin] rounded-full bg-highlight px-[2vmin] py-[0.6vmin] font-display text-[4vmin] leading-tight text-highlight-foreground transition-opacity duration-200 ease-out",
                      !showsAuthor && "opacity-0"
                    )}
                  >
                    <Crown className="h-[1em] w-[1em] shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate">{winner.authorName}</span>
                  </p>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        )}
        <div className="flex min-h-0 flex-col gap-[2vmin]">
          <RoastBubble
            lines={roast}
            awaitingPunchline={round.roastAudioStatus === "pending"}
            className="text-[3vmin]"
          />
          <VoteBars images={round.images} isCounted={step >= SPOTLIGHT_STEP.votes} />
        </div>
      </div>
    </div>
  );
}

const PODIUM_HEIGHTS = ["h-[30vmin]", "h-[22vmin]", "h-[16vmin]"];
const PODIUM_ORDER = ["order-2", "order-1", "order-3"];

function Podium({ state, roast }: { state: DisplayState; roast: string[] }) {
  const ranked = rankPlayers(state.players);

  return (
    <Centered>
      <h1 className="font-display text-[6vmin] leading-tight">Final podium</h1>
      <ol className="flex w-full max-w-[80vw] items-end justify-center gap-[2vmin]">
        {ranked.slice(0, 3).map((player, index) => (
          <motion.li
            key={player._id}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: (2 - index) * 0.1, ease: EASE_OUT }}
            className={cn("flex min-w-0 flex-1 flex-col items-center gap-[1vmin]", PODIUM_ORDER[index])}
          >
            <p className="w-full truncate text-[4.5vmin] leading-tight">{player.displayName}</p>
            <div
              className={cn(
                "flex w-full flex-col items-center justify-center rounded-t-2xl border-2",
                player.rank === 1
                  ? "border-highlight bg-highlight text-highlight-foreground"
                  : "border-border bg-card",
                PODIUM_HEIGHTS[index]
              )}
            >
              <span className="font-display text-[8vmin] leading-none tabular-nums">#{player.rank}</span>
              <span className="text-[3.5vmin] tabular-nums">{player.score} pts</span>
            </div>
          </motion.li>
        ))}
      </ol>
      {ranked.length > 3 && (
        <ol className="flex flex-wrap justify-center gap-[1.5vmin] text-[2.8vmin]">
          {ranked.slice(3).map((player) => (
            <li key={player._id} className="rounded-full border-2 border-border px-[2vmin] tabular-nums">
              #{player.rank} {player.displayName} · {player.score}
            </li>
          ))}
        </ol>
      )}
      <RoastBubble lines={roast} className="max-w-[70vw] text-[3vmin]" />
    </Centered>
  );
}

function Stage({
  state,
  secondsLeft,
  roast,
}: {
  state: DisplayState;
  secondsLeft: number;
  roast: string[];
}) {
  const { status, round } = state;

  if (status === "waiting") return <Lobby state={state} />;
  if (status === "finished") return <Podium state={state} roast={roast} />;
  if (!round) {
    return (
      <Centered>
        <p className="font-display text-[6vmin]">Get ready…</p>
      </Centered>
    );
  }
  if (round.status === "voting") {
    return <Voting key={state.currentRound} round={round} secondsLeft={secondsLeft} />;
  }
  if (round.status === "results" || round.status === "complete") {
    return (
      <Results
        key={state.currentRound}
        round={round}
        roast={roast}
        isFinalRound={(state.currentRound ?? 1) >= state.totalRounds}
      />
    );
  }
  return <QuestionStage state={state} round={round} secondsLeft={secondsLeft} />;
}

export default function DisplayScreen() {
  const { state, secondsLeft } = useDisplayRoom();
  const roast = state?.round?.roastLines?.map((entry) => entry.line) ?? [];
  const voice = useVoiceHost({
    roomKey: state?.code,
    roundKey: state?.currentRound,
    lines: state?.enableVoiceHost ? roast : [],
    audioUrl: state?.round?.roastAudioUrl,
    audioPending: state?.round?.roastAudioStatus === "pending",
  });

  if (state === undefined) {
    return (
      <Screen>
        <Centered>
          <Loader2 className="h-16 w-16 animate-spin text-primary" aria-label="Loading" />
        </Centered>
      </Screen>
    );
  }

  if (state === null) {
    return (
      <Screen>
        <Centered>
          <h1 className="font-display text-[7vmin]">This big screen link isn't valid</h1>
          <p className="text-[3.5vmin] text-muted-foreground">
            Ask the host to open it again from the room lobby.
          </p>
        </Centered>
      </Screen>
    );
  }

  return (
    <Screen>
      <Helmet>
        <title>Big Screen {state.code} — Prompty</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <header className="flex items-center justify-between gap-[2vmin] text-[2.8vmin]">
        <p className="min-w-0 truncate">
          <PromptyWordmark className="inline-block h-[0.8em] text-primary" /> · {state.name}
          {state.status === "playing" && state.currentRound
            ? ` · Round ${state.currentRound}/${state.totalRounds}`
            : ""}
        </p>
        <div className="flex shrink-0 items-center gap-[2vmin]">
          {state.status !== "waiting" && (
            <p>
              {joinAddress(state).text.replace(`/${state.code}`, "")}{" "}
              <span className="font-mono font-bold tracking-[0.12em] text-primary">
                {state.code}
              </span>
            </p>
          )}
          {state.enableVoiceHost ? <VoiceToggle voice={voice} /> : <SoundToggle />}
        </div>
      </header>
      <div className="min-h-0 flex-1">
        <Stage state={state} secondsLeft={secondsLeft} roast={roast} />
      </div>
    </Screen>
  );
}
