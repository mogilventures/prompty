import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Loader2, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { JoinedSentence } from "@/components/game/JoinedSentence";
import { PhaseHeading } from "@/components/game/PhaseHeading";
import type { BasePhaseProps } from "@/features/game/types";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { getConvexErrorMessage } from "@/lib/errors";
import { playGameSfx } from "@/lib/gameSfx";
import { ImpactStyle, triggerWebHaptic } from "@/lib/haptics";
import { getPromptSparks } from "@/lib/promptSparks";
import { cn } from "@/lib/utils";
import { COMEDY_LENSES, DEFAULT_COMEDY_LENS } from "../../../../convex/lib/comedyLens";

const MIN_PROMPT_LENGTH = 3;
const MAX_PROMPT_LENGTH = 200;
const MAX_INPUT_HEIGHT_PX = 122;
const KEYBOARD_GAP_PX = 12;

const PromptPhase: React.FC<BasePhaseProps> = ({ gameState, handleSubmitPrompt }) => {
  const { players, myPrompt, round } = gameState;
  const question = round?.question || "Create something amazing";

  const [prompt, setPrompt] = useState("");
  const [lens, setLens] = useState(DEFAULT_COMEDY_LENS);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sparkPage, setSparkPage] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const submittedRef = useRef<HTMLDivElement>(null);
  const submittedHere = useRef(false);
  const keyboardInset = useKeyboardInset();

  const lockedInCount = players.filter((player) => player.hasSubmitted).length;
  const sparks = getPromptSparks(question, sparkPage);
  const remaining = MAX_PROMPT_LENGTH - prompt.length;

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight + 2, MAX_INPUT_HEIGHT_PX)}px`;
  }, [prompt]);

  useEffect(() => {
    if (myPrompt && submittedHere.current) submittedRef.current?.focus({ preventScroll: true });
  }, [myPrompt]);

  const updatePrompt = (value: string) => {
    setPrompt(value);
    setError(null);
  };

  const submit = async () => {
    if (isSubmitting) return;
    const text = prompt.replace(/\s+/g, " ").trim();
    if (text.length < MIN_PROMPT_LENGTH) {
      setError(`Write at least ${MIN_PROMPT_LENGTH} characters to finish the sentence`);
      inputRef.current?.focus();
      return;
    }

    playGameSfx("pop");
    triggerWebHaptic(ImpactStyle.Light);
    submittedHere.current = true;
    setIsSubmitting(true);
    try {
      await handleSubmitPrompt?.(text, lens);
    } catch (cause) {
      submittedHere.current = false;
      setError(getConvexErrorMessage(cause, "Failed to submit prompt"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const lockedInChip = (
    <span
      className="inline-flex shrink-0 items-center rounded-full bg-secondary px-3 py-1 text-sm font-semibold tabular-nums"
      data-testid="locked-in-count"
    >
      {lockedInCount} / {players.length} locked in
    </span>
  );

  if (myPrompt) {
    return (
      <div className="mx-auto max-w-2xl space-y-4" data-testid="prompt-phase">
        <PhaseHeading className="text-xl text-muted-foreground md:text-xl">
          You're locked in
        </PhaseHeading>
        <div
          ref={submittedRef}
          tabIndex={-1}
          data-testid="prompt-submitted-indicator"
          className="space-y-4 rounded-2xl border-2 border-success bg-success/10 p-5 outline-none"
        >
          <JoinedSentence question={question} punchline={myPrompt} className="text-2xl" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-success">
              <Check className="h-4 w-4" aria-hidden="true" />
              Submitted
            </span>
            {lockedInChip}
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mx-auto max-w-2xl space-y-4"
      data-testid="prompt-phase"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <PhaseHeading>{question}</PhaseHeading>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="prompt-input" className="text-sm font-medium">
            Finish the sentence
          </Label>
          {lockedInChip}
        </div>
        <Textarea
          ref={inputRef}
          id="prompt-input"
          data-testid="prompt-input"
          rows={2}
          maxLength={MAX_PROMPT_LENGTH}
          value={prompt}
          placeholder={`…${sparks[0]}`}
          autoComplete="off"
          enterKeyHint="send"
          aria-invalid={error !== null}
          aria-describedby={error ? "prompt-error prompt-count" : "prompt-count"}
          onChange={(event) => updatePrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submit();
          }}
          className={cn(
            "min-h-[4.5rem] resize-none text-base md:text-base",
            error && "border-destructive"
          )}
        />
        <div className="flex items-start justify-between gap-3 text-sm">
          <p id="prompt-error" className="min-w-0 text-destructive">
            {error}
          </p>
          <span
            id="prompt-count"
            className={cn(
              "ml-auto shrink-0 tabular-nums",
              remaining < 20 ? "font-semibold text-destructive" : "text-muted-foreground"
            )}
          >
            {prompt.length}/{MAX_PROMPT_LENGTH}
            <span className="sr-only"> characters</span>
          </span>
        </div>
        <div role="group" aria-labelledby="lens-label" className="flex items-center gap-2 md:flex-col md:items-start md:gap-1">
          <span id="lens-label" className="shrink-0 text-sm text-muted-foreground">
            Style
          </span>
          <div
            className="-mr-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1 pl-1 pr-4 [scrollbar-width:none] md:-ml-1 md:mr-0 md:max-w-full md:pr-1"
            data-testid="comedy-lens-row"
          >
            {COMEDY_LENSES.map(({ id, label, description }) => (
              <button
                key={id}
                type="button"
                title={description}
                aria-pressed={lens === id}
                onClick={() => setLens(id)}
                className={cn(
                  "relative min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm transition-[transform,background-color,border-color] duration-150 ease-out after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.96] motion-reduce:active:scale-100 md:px-2.5",
                  lens === id
                    ? "border-primary bg-primary/15"
                    : "border-border bg-card hover:bg-accent"
                )}
                data-testid={`lens-chip-${id}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="sticky z-10 bg-background py-1"
        style={{
          bottom: keyboardInset > 0 ? keyboardInset + KEYBOARD_GAP_PX : "env(safe-area-inset-bottom)",
        }}
      >
        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting}
          className="w-full"
          data-testid="submit-prompt-button"
        >
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {isSubmitting ? "Locking in…" : "Lock it in"}
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Need a spark?</h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Show different sparks"
            onClick={() => setSparkPage((page) => page + 1)}
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <ul className="flex flex-wrap gap-2">
          {sparks.map((spark) => (
            <li key={spark}>
              <button
                type="button"
                onClick={() => updatePrompt(spark)}
                className="min-h-11 rounded-full border border-border bg-card px-4 py-2 text-left text-sm transition-[transform,background-color] duration-150 ease-out hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.96] motion-reduce:active:scale-100"
              >
                {spark}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </form>
  );
};

export default PromptPhase;
