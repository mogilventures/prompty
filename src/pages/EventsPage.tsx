import { useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { useMutation } from "convex/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ExternalLink,
  Images,
  Loader2,
  Monitor,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import {
  buildInsideJokeDeck,
  type CustomDeckOccasion,
} from "../../convex/lib/customDeck";
import Header from "@/components/layout/Header";
import SimpleFooter from "@/components/landing/SimpleFooter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getSafeStripeUrl } from "@/lib/externalUrls";
import { getConvexErrorMessage } from "@/lib/errors";
import { SAMPLE_ARTWORK, SAMPLE_ROUND_PROMPT, TEAM_CAT_SAMPLE } from "@/lib/sampleArtwork";
import { useSoloPlay } from "@/hooks/useSoloPlay";

const EVENT_OCCASIONS: ReadonlyArray<{
  readonly id: CustomDeckOccasion;
  readonly label: string;
}> = [
  { id: "bachelorette", label: "Bachelorette / Bachelor" },
  { id: "wedding", label: "Wedding / Shower" },
  { id: "birthday", label: "Milestone Birthday" },
  { id: "custom", label: "House Party / Reunion" },
];

const KIT_PILLARS = [
  {
    icon: Sparkles,
    title: "Private Inside-Joke Deck",
    description:
      "Turn 2 minutes of group-chat lore into 12+ bespoke AI art prompts starring your Guest of Honor's quirks, trips, and catchphrases.",
  },
  {
    icon: QrCode,
    title: "QR Phone Join · Zero Apps",
    description:
      "Guests point their camera at the screen and play in Safari or Chrome in 5 seconds. No downloads, no logins, no awkward setup.",
  },
  {
    icon: Monitor,
    title: "Big-Screen Party Display",
    description:
      "Cast to any living-room TV, Airbnb projector, or private dining room display so up to 12 players per room vote and laugh together.",
  },
  {
    icon: Images,
    title: "Keepsake Recap Gallery",
    description:
      "Walk away with every winning round's artwork and captions in a shareable keepsake gallery for the group chat.",
  },
] as const;

const COMPARISON_ROWS = [
  {
    feature: "Price",
    photoBooth: "$1,200 – $1,800",
    eventKit: "$49 one-time",
  },
  {
    feature: "Personalization",
    photoBooth: "Generic paper props",
    eventKit: "100% custom inside-joke prompt deck",
  },
  {
    feature: "Setup Time",
    photoBooth: "2-hour vendor load-in",
    eventKit: "60 seconds on any TV or laptop",
  },
  {
    feature: "Whole-Room Energy",
    photoBooth: "2 people at a time in a corner",
    eventKit: "Up to 12 players per room simultaneously",
  },
  {
    feature: "Keepsake",
    photoBooth: "Paper strip lost by midnight",
    eventKit: "Digital recap gallery of winning creations",
  },
] as const;

const HERO_SAMPLES = [SAMPLE_ARTWORK[0], SAMPLE_ARTWORK[3], TEAM_CAT_SAMPLE] as const;
const PRIMARY_CTA_LABEL = "Start my event — $49";

const EventsPage = () => {
  const reduceMotion = useReducedMotion();
  const submitEventInquiry = useMutation(api.events.submitEventInquiry);
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const bookingRef = useRef<HTMLElement | null>(null);

  const stripeCheckoutUrl = getSafeStripeUrl(
    import.meta.env.VITE_STRIPE_EVENT_KIT_URL
  );

  const [previewOccasion, setPreviewOccasion] =
    useState<CustomDeckOccasion>("bachelorette");
  const [previewHonoree, setPreviewHonoree] = useState("Maya");
  const [previewJoke1, setPreviewJoke1] = useState("the 2am Taco Bell detour");
  const [previewJoke2, setPreviewJoke2] = useState(
    "always claiming '5 minutes away'"
  );
  const [previewOffset, setPreviewOffset] = useState(0);

  const previewDeck = useMemo(
    () =>
      buildInsideJokeDeck({
        occasion: previewOccasion,
        honoreeName: previewHonoree || "Maya",
        insideJokes: [previewJoke1, previewJoke2],
        quirks: [],
        favoritePlaces: [],
      }),
    [previewOccasion, previewHonoree, previewJoke1, previewJoke2]
  );

  const visiblePreviewCards = useMemo(() => {
    const total = previewDeck.prompts.length;
    if (total === 0) return [];
    const slice: string[] = [];
    for (let i = 0; i < Math.min(3, total); i++) {
      slice.push(previewDeck.prompts[(previewOffset + i) % total]);
    }
    return slice;
  }, [previewDeck.prompts, previewOffset]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [companyOrOccasion, setCompanyOrOccasion] = useState("");
  const [showEventDetails, setShowEventDetails] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [groupSize, setGroupSize] = useState("8");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const scrollToBooking = () => {
    bookingRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const handleCarryPreviewToForm = () => {
    const label =
      EVENT_OCCASIONS.find((o) => o.id === previewOccasion)?.label ?? "Party";
    const honoree = previewHonoree.trim() || "Guest of Honor";
    setCompanyOrOccasion(`${honoree}'s ${label}`);
    const jokes = [previewJoke1.trim(), previewJoke2.trim()].filter(Boolean);
    if (jokes.length > 0) {
      setNotes(`Inside jokes to include: ${jokes.join("; ")}`);
      setShowEventDetails(true);
    }
    scrollToBooking();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedSize = Number.parseInt(groupSize, 10);
    if (!Number.isFinite(parsedSize) || parsedSize < 2 || parsedSize > 500) {
      toast.error("Please enter an estimated group size between 2 and 500.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitEventInquiry({
        kind: "guest_of_honor",
        name,
        email,
        companyOrOccasion,
        eventDate: eventDate.trim() || undefined,
        groupSize: parsedSize,
        notes: notes.trim() || undefined,
      });
      setSubmittedRef(result.inquiryId);
      toast.success(
        "Request received — we'll follow up by email with your setup details and invoice."
      );
    } catch (error) {
      toast.error(
        getConvexErrorMessage(error, "Could not submit your request.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Guest of Honor Event Kit ($49) — Prompty</title>
        <meta
          name="description"
          content="Skip the $1,500 photo booth. Run a custom inside-joke AI art party game for your bachelorette, wedding weekend, or milestone birthday for $49 one-time."
        />
      </Helmet>

      <Header />

      <main className="min-h-screen bg-background">
        <section className="relative overflow-x-clip border-b border-border">
          <div className="container mx-auto px-5 sm:px-8 py-12 md:py-20 max-w-6xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                className="lg:col-span-7 text-center lg:text-left space-y-5"
              >
                <Badge
                  variant="secondary"
                  className="border-transparent bg-highlight px-3 py-1 text-xs font-semibold text-highlight-foreground"
                >
                  Guest of Honor Event Kit · $49 One-Time
                </Badge>

                <h1 className="font-display text-4xl sm:text-5xl md:text-6xl leading-[1.15] text-balance">
                  The $49 party centerpiece that out-laughs a $1,500 photo booth
                </h1>

                <p className="max-w-2xl mx-auto lg:mx-0 text-lg md:text-xl text-muted-foreground leading-relaxed">
                  Built for bachelorette weekends, rehearsal dinners, and milestone birthdays. Turn your group&apos;s inside jokes into a custom AI art party game on the big screen — everyone joins by QR code, zero downloads required.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
                  {stripeCheckoutUrl ? (
                    <Button
                      asChild
                      size="xl"
                      className="w-full sm:w-auto py-3 whitespace-normal"
                    >
                      <a
                        href={stripeCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {PRIMARY_CTA_LABEL}
                        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="xl"
                      onClick={scrollToBooking}
                      className="w-full sm:w-auto py-3 whitespace-normal"
                    >
                      {PRIMARY_CTA_LABEL}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="xl"
                    variant="outline"
                    onClick={scrollToBooking}
                    className="w-full sm:w-auto py-3 whitespace-normal"
                  >
                    Prefer to talk? Tell us about it ↓
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 pt-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                    One-time $49 · No subscription
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                    Up to 12 players per room
                  </span>
                  <button
                    type="button"
                    onClick={() => void startSoloGame()}
                    disabled={isStartingSolo}
                    className="inline-flex min-h-11 -my-2 px-1 -mx-1 items-center gap-1.5 rounded-md font-semibold text-primary hover:underline underline-offset-4 disabled:opacity-60 transition-transform duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {isStartingSolo && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {isStartingSolo
                      ? "Starting free round..."
                      : "Play a free round first →"}
                  </button>
                </div>
              </motion.div>

              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, delay: 0.08, ease: [0.23, 1, 0.32, 1] }}
                className="lg:col-span-5"
              >
                <div className="rounded-2xl border border-border bg-card p-3 shadow-md space-y-3">
                  <p className="text-xs font-medium text-muted-foreground px-1">
                    Sample Prompty artwork · Prompt: “{SAMPLE_ROUND_PROMPT}”
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2 relative aspect-[16/10] overflow-hidden rounded-lg bg-muted">
                      <img
                        src={HERO_SAMPLES[0].src}
                        alt={HERO_SAMPLES[0].alt}
                        width={512}
                        height={512}
                        loading="eager"
                        decoding="async"
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                      />
                    </div>
                    {HERO_SAMPLES.slice(1).map((sample) => (
                      <div
                        key={sample.id}
                        className="relative aspect-square overflow-hidden rounded-lg bg-muted"
                      >
                        <img
                          src={sample.src}
                          alt={sample.alt}
                          width={512}
                          height={512}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        <section className="container mx-auto px-4 py-14 max-w-5xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {KIT_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card
                  key={pillar.title}
                  className="relative border-border bg-card transition-[border-color] duration-150 ease-out hover:border-primary/70"
                >
                  <CardHeader className="pb-2">
                    <div className="rounded-xl inline-flex h-10 w-10 items-center justify-center bg-primary/10 text-primary mb-2">
                      <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                    </div>
                    <CardTitle className="text-lg leading-snug">
                      {pillar.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-muted-foreground leading-relaxed">
                      {pillar.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section
          id="deck-preview"
          className="border-y border-border bg-secondary/30 py-16"
        >
          <div className="container mx-auto px-4 max-w-5xl space-y-8">
            <div className="text-center space-y-2">
              <p className="text-sm font-semibold text-primary">
                Live Interactive Builder
              </p>
              <h2 className="font-display text-2xl sm:text-4xl">
                Preview Your Custom Deck
              </h2>
              <p className="text-muted-foreground max-w-2xl mx-auto">
                Type your Guest of Honor&apos;s name and two inside jokes to see 3 tailored prompt cards right now. Your full Event Kit unlocks 12+ editable cards in your private lobby.
              </p>
            </div>

            <Card className="relative border-primary/50 bg-card">
              <CardContent className="p-6 space-y-6">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Choose event occasion">
                  {EVENT_OCCASIONS.map((item) => {
                    const active = previewOccasion === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setPreviewOccasion(item.id);
                          setPreviewOffset(0);
                        }}
                        className={cn(
                          "rounded-full min-h-11 px-4 py-1.5 border text-sm font-semibold transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:border-foreground/70"
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="preview-honoree">Honoree Name</Label>
                    <Input
                      id="preview-honoree"
                      value={previewHonoree}
                      onChange={(e) => setPreviewHonoree(e.target.value)}
                      placeholder="e.g. Maya"
                      maxLength={48}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="preview-joke-1">Inside Joke #1</Label>
                    <Input
                      id="preview-joke-1"
                      value={previewJoke1}
                      onChange={(e) => setPreviewJoke1(e.target.value)}
                      placeholder="e.g. the 2am Taco Bell detour"
                      maxLength={64}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="preview-joke-2">Inside Joke #2</Label>
                    <Input
                      id="preview-joke-2"
                      value={previewJoke2}
                      onChange={(e) => setPreviewJoke2(e.target.value)}
                      placeholder="e.g. always '5 minutes away'"
                      maxLength={64}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">
                      Sample Prompt Cards · {previewDeck.title}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewOffset(
                          (prev) => (prev + 3) % previewDeck.prompts.length
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 text-xs text-primary hover:underline transition-transform duration-150 ease-out active:scale-[0.96]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Show 3 more
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {visiblePreviewCards.map((cardText, idx) => (
                        <motion.div
                          key={`${previewOffset}-${idx}`}
                          initial={
                            reduceMotion
                              ? { opacity: 0 }
                              : { opacity: 0, y: 8, scale: 0.98 }
                          }
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                          transition={{
                            duration: 0.2,
                            ease: [0.23, 1, 0.32, 1],
                          }}
                          className="rounded-xl border border-border/60 bg-card shadow-sm p-4 flex flex-col justify-between gap-4 min-h-[140px]"
                          data-testid="event-preview-card"
                        >
                          <span className="text-[11px] uppercase tracking-wider text-primary tabular-nums">
                            Round {((previewOffset + idx) % previewDeck.prompts.length) + 1}
                          </span>
                          <p className="text-base leading-snug text-foreground">
                            {cardText}
                          </p>
                          <span className="text-[11px] text-muted-foreground">
                            Private Deck · Moderated
                          </span>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border">
                  <p className="text-sm text-muted-foreground">
                    Love how those sound? Lock in your event kit and we&apos;ll help you load all 12+ cards before kickoff.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleCarryPreviewToForm}
                    className="w-full sm:w-auto shrink-0 py-2 whitespace-normal"
                  >
                    Use These Jokes
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="container mx-auto px-4 py-16 max-w-5xl space-y-6">
          <div className="text-center space-y-2">
            <p className="text-sm font-semibold text-primary">
              Why Hosts Switch
            </p>
            <h2 className="font-display text-2xl sm:text-4xl">
              Compare Against a Traditional Photo Booth
            </h2>
          </div>

          <Card className="overflow-hidden border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-border bg-secondary/50 text-xs uppercase tracking-wider">
                    <th className="p-4">What Matters</th>
                    <th className="p-4 text-muted-foreground">Photo Booth Rental</th>
                    <th className="p-4 text-primary">Prompty Event Kit ($49)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm sm:text-base">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature}>
                      <td className="p-4 font-semibold">{row.feature}</td>
                      <td className="p-4 text-muted-foreground">{row.photoBooth}</td>
                      <td className="p-4 font-medium text-foreground">{row.eventKit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        <section
          ref={bookingRef}
          id="book-event-kit"
          className="border-t border-border bg-secondary/20 py-16"
        >
          <div className="container mx-auto px-4 max-w-3xl space-y-6">
            <div className="text-center space-y-2">
              <p className="text-sm font-semibold text-primary">
                Concierge Booking &amp; Setup
              </p>
              <h2 className="font-display text-2xl sm:text-4xl">
                Get Your $49 Guest of Honor Kit
              </h2>
              <p className="text-muted-foreground">
                Share the basics below and we&apos;ll email your private room setup, custom deck checklist, and invoice.
              </p>
            </div>

            <Card>
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="text-center space-y-4 py-6" data-testid="event-inquiry-success">
                    <div className="rounded-full mx-auto inline-flex h-12 w-12 items-center justify-center bg-success/15 text-success">
                      <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-xl">Request Received</h3>
                    <p className="text-muted-foreground max-w-md mx-auto">
                      Request received (ref{" "}
                      <span className="text-foreground">{submittedRef.slice(0, 12)}</span>
                      ) — we&apos;ll follow up by email at{" "}
                      <span className="text-foreground">{email}</span> with your setup details and invoice.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      {stripeCheckoutUrl && (
                        <Button
                          asChild
                          className="py-2 whitespace-normal"
                        >
                          <a
                            href={stripeCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {PRIMARY_CTA_LABEL}
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                      <Button asChild variant="outline">
                        <Link to="/signup">Create Host Account</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="event-name">Your Name</Label>
                        <Input
                          id="event-name"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Alex Rivera"
                          maxLength={100}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="event-email">Email Address</Label>
                        <Input
                          id="event-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="alex@example.com"
                          maxLength={254}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="event-occasion">Occasion &amp; Honoree</Label>
                      <Input
                        id="event-occasion"
                        required
                        value={companyOrOccasion}
                        onChange={(e) => setCompanyOrOccasion(e.target.value)}
                        placeholder="Maya's Austin Bachelorette"
                        maxLength={120}
                      />
                    </div>

                    <Collapsible
                      open={showEventDetails}
                      onOpenChange={setShowEventDetails}
                    >
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="px-2 text-muted-foreground hover:text-foreground"
                        >
                          <ChevronDown
                            className={cn(
                              "h-4 w-4 transition-transform duration-150",
                              showEventDetails && "rotate-180"
                            )}
                            aria-hidden="true"
                          />
                          Add event details
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-3 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="event-group-size">Group Size</Label>
                            <Input
                              id="event-group-size"
                              type="number"
                              min={2}
                              max={500}
                              value={groupSize}
                              onChange={(e) => setGroupSize(e.target.value)}
                              className="tabular-nums"
                            />
                            <p className="text-xs text-muted-foreground">
                              Up to 12 per room; multi-room coordinated for 13+.
                            </p>
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="event-date">Event Date (Optional)</Label>
                            <Input
                              id="event-date"
                              type="date"
                              value={eventDate}
                              onChange={(e) => setEventDate(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="event-notes">
                            Inside Jokes or Notes (Optional)
                          </Label>
                          <Textarea
                            id="event-notes"
                            rows={3}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Share a couple inside jokes, favorite spots, or anything you want pre-loaded in your private deck."
                            maxLength={1000}
                          />
                        </div>
                      </CollapsibleContent>
                    </Collapsible>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <span>
                        Browser join, zero downloads, and built-in safety guardrails for every guest.
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <Button
                        type="submit"
                        size="lg"
                        disabled={submitting}
                        className="flex-1 py-2.5 whitespace-normal"
                        data-testid="submit-event-inquiry-btn"
                      >
                        {submitting ? "Sending Request..." : "Request Event Kit Setup"}
                      </Button>
                      {stripeCheckoutUrl && (
                        <Button
                          asChild
                          variant="outline"
                          size="lg"
                          className="py-2.5 whitespace-normal"
                        >
                          <a
                            href={stripeCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $49 Directly
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            <p className="text-center text-sm text-muted-foreground">
              Planning a company offsite or remote team social?{" "}
              <Link to="/teams" className="text-primary font-semibold hover:underline">
                See Corporate Team Events ($149) →
              </Link>
            </p>
          </div>
        </section>
      </main>

      <SimpleFooter />
    </>
  );
};

export default EventsPage;
