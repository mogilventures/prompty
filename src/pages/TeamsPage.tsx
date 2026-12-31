import { useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { useMutation } from "convex/react";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Loader2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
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

type TeamInquiryKind =
  | "corporate_event"
  | "team_subscription"
  | "venue_partner";

interface PricingTier {
  readonly kind: TeamInquiryKind;
  readonly name: string;
  readonly price: string;
  readonly cadence: string;
  readonly badge?: string;
  readonly summary: string;
  readonly features: ReadonlyArray<string>;
  readonly ctaLabel: string;
  readonly formSubmitLabel: string;
  readonly stripeEnvKey?: "event" | "monthly";
}

const PRIMARY_CTA_LABEL = "Book Team Event — $149";

const TEAM_TIERS: ReadonlyArray<PricingTier> = [
  {
    kind: "corporate_event",
    name: "Event Pass",
    price: "$149",
    cadence: "per event",
    badge: "Most Popular",
    summary:
      "Turnkey 30–60 minute icebreaker for all-hands, offsites, and quarterly socials.",
    features: [
      "Work-Safe strict moderation included",
      "Zero logins or downloads for teammates",
      "Up to 12 players per room (multi-room for 13+)",
      "Custom 12-card company inside-joke deck",
      "Expensable receipt or invoice",
      "Shareable recap gallery for Slack",
    ],
    ctaLabel: PRIMARY_CTA_LABEL,
    formSubmitLabel: "Request Event Pass Setup",
    stripeEnvKey: "event",
  },
  {
    kind: "team_subscription",
    name: "Team Monthly",
    price: "$99",
    cadence: "per month",
    summary:
      "For People-Ops and engineering managers running recurring Friday rituals and onboarding socials.",
    features: [
      "Unlimited weekly team sessions & rooms",
      "Reusable private company prompt decks",
      "Work-Safe strict moderation included",
      "Priority host support & invoice billing",
      "Cancel anytime — zero seat bloat",
    ],
    ctaLabel: "Start Team Monthly — $99/mo",
    formSubmitLabel: "Request Team Plan Setup",
    stripeEnvKey: "monthly",
  },
  {
    kind: "venue_partner",
    name: "Venue & Agency Partner",
    price: "Custom",
    cadence: "volume licensing",
    summary:
      "For corporate retreat planners, event venues, and facilitators running multi-room programs.",
    features: [
      "Multi-host accounts & white-glove onboarding",
      "Custom client deck templates in 60 seconds",
      "Work-Safe strict moderation included",
      "Net-30 invoicing & partner revenue terms",
    ],
    ctaLabel: "Request Partner Pricing",
    formSubmitLabel: "Request Partner Demo",
  },
];

const OPS_PILLARS = [
  {
    icon: ShieldCheck,
    title: "Work-Safe Moderation Built In",
    description:
      "Pre-generation screening blocks NSFW content, slurs, profanity, and HR-risk phrases before prompts are saved or sent to any image model.",
  },
  {
    icon: QrCode,
    title: "Zero Logins or IT Tickets",
    description:
      "Drop a link in Zoom/Meet chat or show a QR code on the conference TV. Up to 12 teammates per room join from phone or laptop in seconds.",
  },
  {
    icon: Sparkles,
    title: "Custom Company Inside-Joke Deck",
    description:
      "Feed in your team rituals, product launches, and Slack lore to generate 12 Work-Safe custom prompt cards in 60 seconds.",
  },
  {
    icon: FileText,
    title: "Expensable Invoice & Recap Gallery",
    description:
      "Clean invoice for corporate cards plus a highlight gallery of winning creations to share in #general after the session.",
  },
] as const;

const TEAM_HERO_SAMPLES = [TEAM_CAT_SAMPLE, SAMPLE_ARTWORK[2], SAMPLE_ARTWORK[3]] as const;

const TeamsPage = () => {
  const reduceMotion = useReducedMotion();
  const submitEventInquiry = useMutation(api.events.submitEventInquiry);
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const intakeRef = useRef<HTMLElement | null>(null);

  const stripeEventUrl = getSafeStripeUrl(
    import.meta.env.VITE_STRIPE_TEAM_EVENT_URL
  );
  const stripeMonthlyUrl = getSafeStripeUrl(
    import.meta.env.VITE_STRIPE_TEAM_MONTHLY_URL
  );

  const [selectedKind, setSelectedKind] =
    useState<TeamInquiryKind>("corporate_event");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [companyOrOccasion, setCompanyOrOccasion] = useState("");
  const [showEventDetails, setShowEventDetails] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [groupSize, setGroupSize] = useState("8");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const selectedTier =
    TEAM_TIERS.find((tier) => tier.kind === selectedKind) ?? TEAM_TIERS[0];

  const scrollToIntake = (kind?: TeamInquiryKind) => {
    if (kind) {
      setSelectedKind(kind);
    }
    intakeRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const getStripeUrlForTier = (tier: PricingTier): string | null => {
    if (tier.stripeEnvKey === "event") return stripeEventUrl;
    if (tier.stripeEnvKey === "monthly") return stripeMonthlyUrl;
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedSize = Number.parseInt(groupSize, 10);
    if (!Number.isFinite(parsedSize) || parsedSize < 2 || parsedSize > 500) {
      toast.error("Please enter a team size between 2 and 500.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitEventInquiry({
        kind: selectedKind,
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
        <title>Corporate Team Events ($149) — Prompty</title>
        <meta
          name="description"
          content="Work-Safe AI art party game for remote offsites, all-hands warmups, and Friday team rituals. Zero teammate logins, custom company prompt decks, and expensable invoices."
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
                  Corporate Team Events · Work-Safe Included
                </Badge>

                <h1 className="font-display text-4xl sm:text-5xl md:text-6xl leading-[1.15] text-balance">
                  Remote offsites and Friday rituals your team actually looks forward to
                </h1>

                <p className="max-w-2xl mx-auto lg:mx-0 text-lg md:text-xl text-muted-foreground leading-relaxed">
                  Designed for People-Ops, team leads, and remote companies. Launch a Work-Safe AI art showdown in 60 seconds with your own company prompt deck — zero downloads, zero guest accounts, expensable invoice on request.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
                  {stripeEventUrl ? (
                    <Button
                      asChild
                      size="xl"
                      className="w-full sm:w-auto py-3 whitespace-normal"
                    >
                      <a
                        href={stripeEventUrl}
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
                      onClick={() => scrollToIntake("corporate_event")}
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
                    onClick={() => scrollToIntake("corporate_event")}
                    className="w-full sm:w-auto py-3 whitespace-normal"
                  >
                    Prefer to talk? Tell us about it ↓
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 pt-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                    Work-Safe strict moderation
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                    Up to 12 per room · Zero logins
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
                    Work-Safe sample outputs · “{SAMPLE_ROUND_PROMPT}”
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2 relative aspect-[16/10] overflow-hidden rounded-lg bg-muted">
                      <img
                        src={TEAM_HERO_SAMPLES[0].src}
                        alt={TEAM_HERO_SAMPLES[0].alt}
                        width={512}
                        height={512}
                        loading="eager"
                        decoding="async"
                        className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                      />
                    </div>
                    {TEAM_HERO_SAMPLES.slice(1).map((sample) => (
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

        <section id="team-pricing" className="container mx-auto px-5 sm:px-8 py-16 max-w-6xl space-y-8">
          <div className="text-center space-y-2">
            <p className="text-sm font-semibold text-primary">
              Transparent Team Pricing
            </p>
            <h2 className="font-display text-2xl sm:text-4xl">
              Simple, Expensable Plans
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Book a single offsite pass or lock in unlimited weekly rituals. No per-seat procurement headaches.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 auto-rows-fr">
            {TEAM_TIERS.map((tier) => {
              const directUrl = getStripeUrlForTier(tier);
              const isHighlighted = tier.kind === "corporate_event";
              return (
                <Card
                  key={tier.kind}
                  className={cn(
                    "relative flex h-full flex-col bg-card transition-[border-color] duration-150 ease-out",
                    isHighlighted
                      ? "border-primary shadow-lg"
                      : "border-border hover:border-foreground/70"
                  )}
                  data-testid={`team-tier-${tier.kind}`}
                >
                  <CardHeader className="space-y-3">
                    <div className="flex items-center justify-between gap-2 min-h-7">
                      <CardTitle className="text-lg">
                        {tier.name}
                      </CardTitle>
                      {tier.badge && (
                        <Badge>{tier.badge}</Badge>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-3xl sm:text-4xl tabular-nums">
                        {tier.price}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {tier.cadence}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed min-h-[3.75rem]">
                      {tier.summary}
                    </p>
                  </CardHeader>

                  <CardContent className="flex-1 space-y-3">
                    <ul className="space-y-2.5 text-sm">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className="h-4 w-4 text-primary shrink-0 mt-0.5"
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>

                  <div className="p-6 pt-2 space-y-2 mt-auto">
                    {directUrl ? (
                      <>
                        <Button
                          asChild
                          variant={isHighlighted ? "default" : "secondary"}
                          className="w-full py-2.5 whitespace-normal"
                        >
                          <a
                            href={directUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {tier.ctaLabel}
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </a>
                        </Button>
                        <button
                          type="button"
                          onClick={() => scrollToIntake(tier.kind)}
                          className="w-full min-h-9 text-center text-xs text-muted-foreground hover:text-foreground hover:underline py-1"
                        >
                          Need an invoice or custom deck? Tell us about it ↓
                        </button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant={isHighlighted ? "default" : "outline"}
                        onClick={() => scrollToIntake(tier.kind)}
                        className="w-full py-2.5 whitespace-normal"
                      >
                        {tier.ctaLabel}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="border-y border-border bg-secondary/30 py-16">
          <div className="container mx-auto px-4 max-w-5xl space-y-8">
            <div className="text-center space-y-2">
              <p className="text-sm font-semibold text-primary">
                Built for People-Ops &amp; HR
              </p>
              <h2 className="font-display text-2xl sm:text-4xl">
                Safe, Fast &amp; Zero-Friction for Every Teammate
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {OPS_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <Card key={pillar.title} className="border-border bg-card">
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
          </div>
        </section>

        <section ref={intakeRef} id="book-team-event" className="py-16">
          <div className="container mx-auto px-4 max-w-3xl space-y-6">
            <div className="text-center space-y-2">
              <p className="text-sm font-semibold text-primary">
                Concierge Booking &amp; Invoice Request
              </p>
              <h2 className="font-display text-2xl sm:text-4xl">
                Set Up Your Next Team Session
              </h2>
              <p className="text-muted-foreground">
                Share the essentials below and we&apos;ll email your setup link, custom deck options, and expensable invoice.
              </p>
            </div>

            <Card>
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="text-center space-y-4 py-6" data-testid="team-inquiry-success">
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
                      {stripeEventUrl && selectedKind === "corporate_event" && (
                        <Button
                          asChild
                          className="py-2 whitespace-normal"
                        >
                          <a
                            href={stripeEventUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {PRIMARY_CTA_LABEL}
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                      <Button asChild variant="outline">
                        <Link to="/signup">Launch a Test Room</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm">Select Plan</Label>
                      <div
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                        role="radiogroup"
                        aria-label="Team event plan"
                      >
                        {TEAM_TIERS.map((tier) => {
                          const active = selectedKind === tier.kind;
                          return (
                            <button
                              key={tier.kind}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setSelectedKind(tier.kind)}
                              className={cn(
                                "rounded-xl min-h-14 p-3 border text-left transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                active
                                  ? "bg-primary/15 border-primary text-foreground"
                                  : "bg-background border-border text-muted-foreground hover:border-foreground/70 hover:text-foreground"
                              )}
                            >
                              <div className="text-sm font-display leading-tight">
                                {tier.name}
                              </div>
                              <div className="text-xs mt-1 tabular-nums">
                                {tier.price} {tier.cadence}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="team-name">Your Name</Label>
                        <Input
                          id="team-name"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Jordan Kim"
                          maxLength={100}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="team-email">Work Email</Label>
                        <Input
                          id="team-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="jordan@company.com"
                          maxLength={254}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="team-company">Company or Team Name</Label>
                      <Input
                        id="team-company"
                        required
                        value={companyOrOccasion}
                        onChange={(e) => setCompanyOrOccasion(e.target.value)}
                        placeholder="Acme Product & Engineering"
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
                            <Label htmlFor="team-size">Team Size</Label>
                            <Input
                              id="team-size"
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
                            <Label htmlFor="team-date">Target Date (Optional)</Label>
                            <Input
                              id="team-date"
                              type="date"
                              value={eventDate}
                              onChange={(e) => setEventDate(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="team-notes">
                            Company Themes, Billing Notes, or Questions (Optional)
                          </Label>
                          <Textarea
                            id="team-notes"
                            rows={3}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="e.g. Q3 engineering offsite on Zoom, need PDF invoice for expensing + 12 custom team prompt cards."
                            maxLength={1000}
                          />
                        </div>
                      </CollapsibleContent>
                    </Collapsible>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Building2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <span>
                        100% Work-Safe experience — strict pre-generation moderation included.
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <Button
                        type="submit"
                        size="lg"
                        disabled={submitting}
                        className="flex-1 py-2.5 whitespace-normal"
                        data-testid="submit-team-inquiry-btn"
                      >
                        {submitting
                          ? "Sending Request..."
                          : selectedTier.formSubmitLabel}
                      </Button>
                      {stripeEventUrl && selectedKind === "corporate_event" && (
                        <Button
                          asChild
                          variant="outline"
                          size="lg"
                          className="py-2.5 whitespace-normal"
                        >
                          <a
                            href={stripeEventUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $149 Now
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
              Hosting a birthday, wedding weekend, or bachelorette?{" "}
              <Link to="/events" className="text-primary font-semibold hover:underline">
                See Guest of Honor Event Kits ($49) →
              </Link>
            </p>
          </div>
        </section>
      </main>

      <SimpleFooter />
    </>
  );
};

export default TeamsPage;
