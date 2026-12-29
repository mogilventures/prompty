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
  ExternalLink,
  FileText,
  Images,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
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
  readonly stripeEnvKey?: "event" | "monthly";
}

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
    ctaLabel: "Book Event Pass — $149",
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
    ctaLabel: "Team Monthly — $99/mo",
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
    ctaLabel: "Partner Pricing",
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

const TeamsPage = () => {
  const reduceMotion = useReducedMotion();
  const submitEventInquiry = useMutation(api.events.submitEventInquiry);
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
  const [eventDate, setEventDate] = useState("");
  const [groupSize, setGroupSize] = useState("8");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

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
                Corporate Team Events · Work-Safe Included
              </Badge>

              <h1 className="font-display text-2xl sm:text-4xl md:text-5xl leading-tight max-w-4xl mx-auto">
                Remote offsites and Friday rituals your team actually looks forward to
              </h1>

              <p className="mx-auto max-w-2xl text-lg md:text-xl text-muted-foreground">
                Designed for People-Ops, team leads, and remote companies. Launch a Work-Safe AI art showdown in 60 seconds with your own company prompt deck — zero downloads, zero guest accounts, expensable invoice on request.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                {stripeEventUrl ? (
                  <Button
                    asChild
                    size="xl"
                    variant="neon"
                    className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                  >
                    <a
                      href={stripeEventUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Book Event Pass — $149
                      <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="xl"
                    variant="neon"
                    onClick={() => scrollToIntake("corporate_event")}
                    className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                  >
                    Book Team Event — $149
                    <ArrowRight className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                  </Button>
                )}

                <Button
                  type="button"
                  size="xl"
                  variant="outline"
                  onClick={() => {
                    document
                      .getElementById("team-pricing")
                      ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
                  }}
                  className="w-full sm:w-auto h-auto min-h-12 py-3 whitespace-normal text-center leading-snug"
                >
                  Compare Plans
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-sm font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  Work-Safe strict moderation included
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  Up to 12 per room · Zero logins
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Images className="h-4 w-4 text-primary" aria-hidden="true" />
                  Slack-ready recap gallery
                </span>
              </div>
            </motion.div>
          </div>
        </section>

        <section id="team-pricing" className="container mx-auto px-4 py-16 max-w-6xl space-y-8">
          <div className="text-center space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
              Transparent Team Pricing
            </p>
            <h2 className="font-display text-xl sm:text-3xl">
              Simple, Expensable Plans
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Book a single offsite pass or lock in unlimited weekly rituals. No per-seat procurement headaches.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {TEAM_TIERS.map((tier) => {
              const directUrl = getStripeUrlForTier(tier);
              const isHighlighted = tier.kind === "corporate_event";
              return (
                <Card
                  key={tier.kind}
                  className={cn(
                    "relative flex flex-col justify-between bg-card transition-[border-color] duration-150 ease-out",
                    isHighlighted
                      ? "border-primary shadow-[6px_6px_0_0_hsl(var(--primary)/0.25)]"
                      : "border-border hover:border-foreground/70"
                  )}
                  data-testid={`team-tier-${tier.kind}`}
                >
                  <div>
                    <CardHeader className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="font-display text-base">
                          {tier.name}
                        </CardTitle>
                        {tier.badge && (
                          <Badge className="rounded-none font-mono text-[10px] uppercase">
                            {tier.badge}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-display text-3xl sm:text-4xl tabular-nums">
                          {tier.price}
                        </span>
                        <span className="text-sm font-mono text-muted-foreground">
                          {tier.cadence}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {tier.summary}
                      </p>
                    </CardHeader>

                    <CardContent className="space-y-3">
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
                  </div>

                  <div className="p-6 pt-0 space-y-2">
                    {directUrl ? (
                      <>
                        <Button
                          asChild
                          variant={isHighlighted ? "neon" : "default"}
                          className="w-full h-auto min-h-10 py-2.5 whitespace-normal text-center leading-snug"
                        >
                          <a
                            href={directUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {tier.ctaLabel}
                            <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
                          </a>
                        </Button>
                        <button
                          type="button"
                          onClick={() => scrollToIntake(tier.kind)}
                          className="w-full text-center text-xs font-mono text-muted-foreground hover:text-foreground hover:underline py-1"
                        >
                          Need an invoice or custom deck? Request setup →
                        </button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant={isHighlighted ? "neon" : "outline"}
                        onClick={() => scrollToIntake(tier.kind)}
                        className="w-full h-auto min-h-10 py-2.5 whitespace-normal text-center leading-snug"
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
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
                Built for People-Ops &amp; HR
              </p>
              <h2 className="font-display text-xl sm:text-3xl">
                Safe, Fast &amp; Zero-Friction for Every Teammate
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {OPS_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <Card key={pillar.title} className="border-border bg-card">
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
          </div>
        </section>

        <section ref={intakeRef} id="book-team-event" className="py-16">
          <div className="container mx-auto px-4 max-w-3xl space-y-6">
            <div className="text-center space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
                Concierge Booking &amp; Invoice Request
              </p>
              <h2 className="font-display text-xl sm:text-3xl">
                Set Up Your Next Team Session
              </h2>
              <p className="text-muted-foreground">
                Pick your plan, tell us your team size and target date, and we&apos;ll follow up by email with your setup details and invoice.
              </p>
            </div>

            <Card className="border-2 border-foreground bg-card">
              <CardContent className="p-6 sm:p-8">
                {submittedRef ? (
                  <div className="text-center space-y-4 py-6" data-testid="team-inquiry-success">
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
                      {stripeEventUrl && selectedKind === "corporate_event" && (
                        <Button
                          asChild
                          variant="neon"
                          className="h-auto min-h-10 py-2 whitespace-normal text-center leading-snug"
                        >
                          <a
                            href={stripeEventUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $149 Now
                            <ExternalLink className="h-4 w-4 ml-1 shrink-0" aria-hidden="true" />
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
                      <Label className="text-xs font-display">Select Plan</Label>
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
                                "p-3 border-2 text-left transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                active
                                  ? "bg-primary/15 border-primary text-foreground"
                                  : "bg-background border-border text-muted-foreground hover:border-foreground/70 hover:text-foreground"
                              )}
                            >
                              <div className="text-xs font-display leading-tight">
                                {tier.name}
                              </div>
                              <div className="text-xs font-mono mt-1 tabular-nums">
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

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5 sm:col-span-2">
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
                      <div className="space-y-1.5">
                        <Label htmlFor="team-size">Team Size</Label>
                        <Input
                          id="team-size"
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
                      Up to 12 players per room. For 13–500 teammates, we coordinate multi-room setup.
                    </p>

                    <div className="space-y-1.5">
                      <Label htmlFor="team-date">Target Event Date (Optional)</Label>
                      <Input
                        id="team-date"
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                      />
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
                        className="rounded-none border-2 border-input bg-background"
                      />
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Building2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <span>
                        100% text-prompt Work-Safe experience — strict pre-generation moderation included.
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <Button
                        type="submit"
                        variant="neon"
                        size="lg"
                        disabled={submitting}
                        className="flex-1 h-auto min-h-11 py-2.5 whitespace-normal text-center leading-snug"
                        data-testid="submit-team-inquiry-btn"
                      >
                        {submitting ? "Sending Request..." : "Request Team Setup"}
                      </Button>
                      {stripeEventUrl && selectedKind === "corporate_event" && (
                        <Button
                          asChild
                          variant="outline"
                          size="lg"
                          className="h-auto min-h-11 py-2.5 whitespace-normal text-center leading-snug"
                        >
                          <a
                            href={stripeEventUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay $149 Now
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
