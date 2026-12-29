import { useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { useMutation } from "convex/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  ExternalLink,
  Images,
  Monitor,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import {
  buildInsideJokeDeck,
  type CustomDeckOccasion,
} from "../../convex/lib/customDeck";
import Header from "@/components/layout/Header";
import SimpleFooter from "@/components/landing/SimpleFooter";
import { Button } from "@/components/ui/8bit/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card";
import { Input } from "@/components/ui/8bit/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getSafeStripeUrl } from "@/lib/externalUrls";
import { getConvexErrorMessage } from "@/lib/errors";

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

const EventsPage = () => {
  const reduceMotion = useReducedMotion();
  const submitEventInquiry = useMutation(api.events.submitEventInquiry);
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
  const [eventDate, setEventDate] = useState("");
  const [groupSize, setGroupSize] = useState("8");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const scrollToBooking = () => {
    bookingRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  };

  const handleCarryPreviewToForm = () => {
    const label =
      EVENT_OCCASIONS.find((o) => o.id === previewOccasion)?.label ?? "Party";
    const honoree = previewHonoree.trim() || "Guest of Honor";
    setCompanyOrOccasion(`${honoree}'s ${label}`);
    const jokes = [previewJoke1.trim(), previewJoke2.trim()].filter(Boolean);
    if (jokes.length > 0) {
      setNotes(`Inside jokes to include: ${jokes.join("; ")}`);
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
        <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-[hsl(var(--hero-start))] to-background">
          <div className="absolute inset-0 bg-checker opacity-10" aria-hidden="true" />
          <div className="relative container mx-auto px-4 py-16 md:py-24 max-w-5xl">
            <motion.div
              initial={reduceMotion ? undefined : { opacity: 0, y: 18 }}
              animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
              className="text-center space-y-6"
            >
              <Badge
                variant="secondary"
                className="rounded-none border-2 border-primary/50 bg-primary/10 text-foreground font-mono text-xs uppercase tracking-[0.16em] px-3 py-1"
              >
                Guest of Honor Event Kit · $49 One-Time
              </Badge>

              <h1 className="font-display text-2xl sm:text-4xl md:text-5xl leading-tight max-w-4xl mx-auto">
                The $49 party centerpiece that out-laughs a $1,500 photo booth
              </h1>

              <p className="mx-auto max-w-2xl text-lg md:text-xl text-muted-foreground">
                Built for bachelorette weekends, rehearsal dinners, and milestone birthdays. Turn your group&apos;s inside jokes into a custom AI art party game on the big screen — everyone joins by QR code, zero downloads required.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                {stripeCheckoutUrl ? (
                  <Button
                    asChild
                    size="xl"
                    variant="neon"
                    className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                  >
                    <a
                      href={stripeCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Buy Event Kit — $49
                      <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="xl"
                    variant="neon"
                    onClick={scrollToBooking}
                    className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                  >
                    Reserve Event Kit — $49
                    <ArrowRight className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                  </Button>
                )}

                <Button
                  type="button"
                  size="xl"
                  variant="outline"
                  onClick={() => {
                    document
                      .getElementById("deck-preview")
                      ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
                  }}
                  className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                >
                  <Wand2 className="h-4 w-4 mr-1 shrink-0" aria-hidden="true" />
                  Preview Deck
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-sm font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                  One-time $49 · No subscription
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                  Up to 12 players per room
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                  Built-in prompt safety guardrails
                </span>
              </div>
            </motion.div>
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
                    <div className="inline-flex h-10 w-10 items-center justify-center border-2 border-primary/50 bg-primary/10 text-primary mb-2">
                      <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-sm sm:text-base leading-snug">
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
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
                Live Interactive Builder
              </p>
              <h2 className="font-display text-xl sm:text-3xl">
                Preview Your Custom Deck
              </h2>
              <p className="text-muted-foreground max-w-2xl mx-auto">
                Type your Guest of Honor&apos;s name and two inside jokes to see 3 tailored prompt cards right now. Your full Event Kit unlocks 12+ editable cards in your private lobby.
              </p>
            </div>

            <Card className="relative border-primary/60 bg-card">
              <div className="absolute top-0 left-0 w-1.5 h-1.5 bg-primary -translate-x-px -translate-y-px" aria-hidden="true" />
              <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-primary translate-x-px -translate-y-px" aria-hidden="true" />
              <div className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-primary -translate-x-px translate-y-px" aria-hidden="true" />
              <div className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-primary translate-x-px translate-y-px" aria-hidden="true" />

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
                          "px-3 py-1.5 border-2 text-xs font-mono uppercase tracking-wider transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
                    <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                      Sample Prompt Cards · {previewDeck.title}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewOffset(
                          (prev) => (prev + 3) % previewDeck.prompts.length
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-primary hover:underline transition-[transform] duration-150 ease-out active:scale-[0.96]"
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
                          className="border-2 border-foreground/80 bg-background p-4 flex flex-col justify-between gap-4 min-h-[140px]"
                          data-testid="event-preview-card"
                        >
                          <span className="text-[11px] font-mono uppercase tracking-wider text-primary tabular-nums">
                            Round {((previewOffset + idx) % previewDeck.prompts.length) + 1}
                          </span>
                          <p className="text-base leading-snug text-foreground">
                            {cardText}
                          </p>
                          <span className="text-[11px] font-mono text-muted-foreground">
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
                    variant="default"
                    onClick={handleCarryPreviewToForm}
                    className="w-full sm:w-auto shrink-0 h-auto min-h-10 py-2 whitespace-normal text-center leading-snug"
                  >
                    Use These Jokes
                    <ArrowRight className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="container mx-auto px-4 py-16 max-w-5xl space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
              Why Hosts Switch
            </p>
            <h2 className="font-display text-xl sm:text-3xl">
              Compare Against a Traditional Photo Booth
            </h2>
          </div>

          <Card className="overflow-hidden border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-border bg-secondary/50 text-xs font-mono uppercase tracking-wider">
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
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
                Concierge Booking &amp; Setup
              </p>
              <h2 className="font-display text-xl sm:text-3xl">
                Reserve Your $49 Guest of Honor Kit
              </h2>
              <p className="text-muted-foreground">
                Tell us about your event and we&apos;ll follow up by email with your private room setup details, custom deck checklist, and invoice.
              </p>
            </div>

            <Card className="border-2 border-foreground bg-card">
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="text-center space-y-4 py-6" data-testid="event-inquiry-success">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center border-2 border-success bg-success/15 text-success">
                      <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-lg">Request Received</h3>
                    <p className="text-muted-foreground max-w-md mx-auto">
                      Request received (ref{" "}
                      <span className="font-mono text-foreground">{submittedRef.slice(0, 12)}</span>
                      ) — we&apos;ll follow up by email at{" "}
                      <span className="font-mono text-foreground">{email}</span> with your setup details and invoice.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      {stripeCheckoutUrl && (
                        <Button
                          asChild
                          variant="neon"
                          className="h-auto min-h-10 py-2 whitespace-normal text-center leading-snug"
                        >
                          <a
                            href={stripeCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $49 Now
                            <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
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

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5 sm:col-span-2">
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
                      <div className="space-y-1.5">
                        <Label htmlFor="event-group-size">Group Size</Label>
                        <Input
                          id="event-group-size"
                          type="number"
                          min={2}
                          max={500}
                          required
                          value={groupSize}
                          onChange={(e) => setGroupSize(e.target.value)}
                          className="tabular-nums"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground -mt-2">
                      Up to 12 players per room. For 13–500 guests, we coordinate multi-room setup.
                    </p>

                    <div className="space-y-1.5">
                      <Label htmlFor="event-date">Event Date (Optional)</Label>
                      <Input
                        id="event-date"
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="event-notes">
                        Inside Jokes or Concierge Notes (Optional)
                      </Label>
                      <Textarea
                        id="event-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Share a couple inside jokes, favorite spots, or anything you want pre-loaded in your private deck."
                        maxLength={1000}
                        className="rounded-none border-2 border-input bg-background"
                      />
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <span>
                        100% text-prompt &amp; inside-joke creative party game — browser join, zero downloads required.
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <Button
                        type="submit"
                        variant="neon"
                        size="lg"
                        disabled={submitting}
                        className="flex-1 h-auto min-h-11 py-2.5 whitespace-normal text-center leading-snug"
                        data-testid="submit-event-inquiry-btn"
                      >
                        {submitting ? "Sending Request..." : "Request Event Kit"}
                      </Button>
                      {stripeCheckoutUrl && (
                        <Button
                          asChild
                          variant="outline"
                          size="lg"
                          className="h-auto min-h-11 py-2.5 whitespace-normal text-center leading-snug"
                        >
                          <a
                            href={stripeCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $49 Directly
                            <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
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
