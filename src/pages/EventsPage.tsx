import { useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { buildInsideJokeDeck, type CustomDeckOccasion } from "../../convex/lib/customDeck";
import EditorialHero from "@/components/landing/EditorialHero";
import InquiryForm from "@/components/landing/InquiryForm";
import NumberedList from "@/components/landing/NumberedList";
import PhotoPrintStack from "@/components/landing/PhotoPrintStack";
import PracticeButton from "@/components/landing/PracticeButton";
import SimpleFooter from "@/components/landing/SimpleFooter";
import Header from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSafeStripeUrl } from "@/lib/externalUrls";
import { EMPTY_INQUIRY, type InquiryDraft } from "@/lib/inquiryDraft";
import { SAMPLE_ARTWORK, TEAM_CAT_SAMPLE } from "@/lib/sampleArtwork";

interface HeroOccasion {
  readonly occasion: CustomDeckOccasion;
  readonly label: string;
  readonly ending: string;
  readonly print: { readonly id: string; readonly src: string; readonly alt: string };
}

const HERO_OCCASIONS: ReadonlyArray<HeroOccasion> = [
  {
    occasion: "bachelorette",
    label: "Bachelorette",
    ending: "the 2am taco detour.",
    print: SAMPLE_ARTWORK[0],
  },
  {
    occasion: "birthday",
    label: "30th birthday",
    ending: "building her own gift.",
    print: TEAM_CAT_SAMPLE,
  },
  {
    occasion: "wedding",
    label: "Wedding weekend",
    ending: "the dog gave the toast.",
    print: SAMPLE_ARTWORK[3],
  },
];

const HERO_PRINTS = HERO_OCCASIONS.map(({ print }) => print);

const DECK_OCCASIONS: ReadonlyArray<{
  readonly id: CustomDeckOccasion;
  readonly label: string;
}> = [
  { id: "bachelorette", label: "Bachelorette" },
  { id: "birthday", label: "Birthday" },
  { id: "wedding", label: "Wedding" },
  { id: "custom", label: "House party" },
];

const KIT_CONTENTS = [
  {
    lead: "Private inside-joke deck.",
    detail: "Twelve custom cards tailored to the guest of honor, editable anytime.",
  },
  {
    lead: "QR phone join and TV mode.",
    detail: "Put the room on a big screen; guests play straight from Safari or Chrome.",
  },
  {
    lead: "Keepsake recap gallery.",
    detail: "Every winning image saved in a shareable link and printable highlight cards.",
  },
] as const;

const FORM_COPY = {
  namePlaceholder: "Alex Rivera",
  emailLabel: "Email",
  emailPlaceholder: "alex@example.com",
  subjectLabel: "Occasion",
  subjectPlaceholder: "Maya's bachelorette",
  notesLabel: "Inside jokes or notes (optional)",
  notesPlaceholder: "The jokes, places and habits you want in the deck.",
} as const;

const HEADING_CLASS =
  "font-editorial text-4xl font-extrabold leading-none tracking-[-0.025em] md:text-5xl";

const EventsPage = () => {
  const stripeCheckoutUrl = getSafeStripeUrl(import.meta.env.VITE_STRIPE_EVENT_KIT_URL);
  const requestRef = useRef<HTMLElement>(null);

  const [heroIndex, setHeroIndex] = useState(0);
  const [occasion, setOccasion] = useState<CustomDeckOccasion>("bachelorette");
  const [honoree, setHonoree] = useState("Maya");
  const [firstJoke, setFirstJoke] = useState("the 2am taco detour");
  const [secondJoke, setSecondJoke] = useState('the "5 minutes away" text');
  const [draft, setDraft] = useState(EMPTY_INQUIRY);

  const deck = useMemo(
    () =>
      buildInsideJokeDeck({
        occasion,
        honoreeName: honoree,
        insideJokes: [firstJoke, secondJoke],
        quirks: [],
        favoritePlaces: [],
      }),
    [occasion, honoree, firstJoke, secondJoke]
  );

  const updateDraft = (patch: Partial<InquiryDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const showHeroOccasion = (index: number) => {
    setHeroIndex(index);
    setOccasion(HERO_OCCASIONS[index].occasion);
  };

  const carryDeckToRequest = () => {
    const label = DECK_OCCASIONS.find(({ id }) => id === occasion)?.label ?? "Party";
    const jokes = [firstJoke.trim(), secondJoke.trim()].filter(Boolean);
    updateDraft({
      companyOrOccasion: `${honoree.trim() || "Guest of honor"}'s ${label.toLowerCase()}`,
      ...(jokes.length > 0 && {
        notes: `Inside jokes to include: ${jokes.join("; ")}`,
        showDetails: true,
      }),
    });
    requestRef.current?.scrollIntoView();
  };

  return (
    <>
      <Helmet>
        <title>Guest of Honor Event Kit ($49) — Prompty</title>
        <meta
          name="description"
          content="A private AI party game built from your group's inside jokes, for bachelorettes, birthdays and wedding weekends. $49 one-time. Guests join by QR code."
        />
      </Helmet>

      <Header />

      <main>
        <EditorialHero
          stem="A photo of Maya right after"
          ending={HERO_OCCASIONS[heroIndex].ending}
          endingClassName="min-h-[1.96em] text-white"
          ground="#b8761c"
          className="text-ink"
          print={
            <PhotoPrintStack
              prints={HERO_PRINTS}
              activeIndex={heroIndex}
              onDeal={(step) =>
                showHeroOccasion((heroIndex + step + HERO_PRINTS.length) % HERO_PRINTS.length)
              }
              className="w-full"
            />
          }
        >
          <p className="max-w-[40ch] text-lg font-medium leading-snug sm:text-xl">
            A private deck built from your group&apos;s inside jokes. Guests scan a QR code and
            play on their phones.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button
              asChild
              size="lg"
              className="bg-ink text-paper shadow-none hover:bg-ink/90 hover:brightness-100 focus-visible:outline-ink"
            >
              {stripeCheckoutUrl ? (
                <a href={stripeCheckoutUrl} target="_blank" rel="noopener noreferrer">
                  Start your party — $49
                </a>
              ) : (
                <a href="#event-request">Start your party — $49</a>
              )}
            </Button>
            <PracticeButton className="text-ink focus-visible:outline-ink">
              Play a free round first
            </PracticeButton>
          </div>

          <p className="mt-4 text-[15px] font-medium">
            Up to 12 players per room. No app. No guest sign-up.
          </p>

          <div
            role="group"
            aria-label="Sample prints by occasion"
            className="mt-6 flex flex-wrap items-center gap-2"
          >
            <span aria-hidden="true" className="mr-1 text-[15px] font-medium">
              Sample prints:
            </span>
            {HERO_OCCASIONS.map(({ occasion: id, label }, index) => (
              <button
                key={id}
                type="button"
                aria-pressed={index === heroIndex}
                onClick={() => showHeroOccasion(index)}
                className="min-h-11 rounded-full border border-ink/30 px-4 text-[15px] font-medium transition-[transform,border-color] duration-150 ease-out hover:border-ink/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[0.96] motion-reduce:active:scale-100 aria-pressed:border-ink aria-pressed:shadow-[inset_0_0_0_1px_theme(colors.ink)]"
              >
                {label}
              </button>
            ))}
          </div>
        </EditorialHero>

        <section aria-labelledby="deck-heading" className="border-t border-border">
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <div className="md:col-span-5">
              <h2 id="deck-heading" className={HEADING_CLASS}>
                Try it with your group.
              </h2>

              <div
                role="group"
                aria-label="Deck occasion"
                className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-input bg-input"
              >
                {DECK_OCCASIONS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={occasion === id}
                    onClick={() => setOccasion(id)}
                    className="min-h-11 bg-background px-3 font-medium transition-[background-color,color] duration-150 ease-out hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring aria-pressed:bg-foreground aria-pressed:text-background"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-6 space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="deck-honoree">Guest of honor</Label>
                  <Input
                    id="deck-honoree"
                    value={honoree}
                    onChange={(e) => setHonoree(e.target.value)}
                    placeholder="Maya"
                    maxLength={48}
                    className="rounded-[4px] md:text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="deck-joke-1">Inside joke 1</Label>
                  <Input
                    id="deck-joke-1"
                    value={firstJoke}
                    onChange={(e) => setFirstJoke(e.target.value)}
                    placeholder="the 2am taco detour"
                    maxLength={64}
                    className="rounded-[4px] md:text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="deck-joke-2">Inside joke 2</Label>
                  <Input
                    id="deck-joke-2"
                    value={secondJoke}
                    onChange={(e) => setSecondJoke(e.target.value)}
                    placeholder='the "5 minutes away" text'
                    maxLength={64}
                    className="rounded-[4px] md:text-base"
                  />
                </div>
              </div>
            </div>

            <div className="md:col-span-7">
              <ol aria-label="Sample cards" className="divide-y divide-border border-y border-border">
                {deck.prompts.slice(0, 3).map((prompt, index) => (
                  <li
                    key={index}
                    data-testid="event-preview-card"
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-baseline gap-x-4 py-7 sm:grid-cols-[4rem_minmax(0,1fr)]"
                  >
                    <span aria-hidden="true" className="font-mono text-sm text-muted-foreground">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <p className="text-pretty break-words font-editorial text-xl font-bold leading-snug md:text-2xl">
                      {prompt}
                    </p>
                  </li>
                ))}
              </ol>
              <Button
                type="button"
                variant="link"
                size="lg"
                onClick={carryDeckToRequest}
                className="mt-4 px-0 font-sans font-semibold text-foreground underline decoration-2 underline-offset-[6px] hover:decoration-[3px]"
              >
                Use these in my request →
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="kit-heading" className="border-t border-border">
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <h2 id="kit-heading" className={`${HEADING_CLASS} md:col-span-4`}>
              What&apos;s in the kit.
            </h2>
            <div className="md:col-span-8">
              <NumberedList items={KIT_CONTENTS} />
            </div>
          </div>
        </section>

        <section
          ref={requestRef}
          id="event-request"
          aria-labelledby="request-heading"
          className="scroll-mt-14 border-t border-border"
        >
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <div className="md:col-span-5">
              <h2 id="request-heading" className={HEADING_CLASS}>
                Book the party.
              </h2>
              <p className="mt-8 flex items-baseline gap-3 border-y border-border py-5">
                <span className="font-mono text-4xl font-medium tabular-nums">$49</span>
                <span className="text-lg text-muted-foreground">once, for the whole party</span>
              </p>
              <p className="mt-5 max-w-[40ch] text-lg leading-snug">
                Send the basics and we&apos;ll follow up by email with your setup details and
                invoice. The form doesn&apos;t charge you.
              </p>
              {stripeCheckoutUrl && (
                <Button asChild variant="outline" size="lg" className="mt-6">
                  <a href={stripeCheckoutUrl} target="_blank" rel="noopener noreferrer">
                    Pay $49 by card
                  </a>
                </Button>
              )}
              <p className="mt-6 text-muted-foreground">
                Planning something for work?{" "}
                <Link
                  to="/teams"
                  className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Team events, $149
                </Link>
              </p>
            </div>
            <div className="md:col-span-7">
              <InquiryForm
                idPrefix="event"
                kind="guest_of_honor"
                submitLabel="Request Event Kit Setup"
                draft={draft}
                onDraftChange={updateDraft}
                copy={FORM_COPY}
              />
            </div>
          </div>
        </section>
      </main>

      <SimpleFooter />
    </>
  );
};

export default EventsPage;
