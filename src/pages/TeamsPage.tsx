import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import type { EventInquiryKind } from "../../convex/lib/eventInquiry";
import EditorialHero from "@/components/landing/EditorialHero";
import InquiryForm from "@/components/landing/InquiryForm";
import NumberedList from "@/components/landing/NumberedList";
import PracticeButton from "@/components/landing/PracticeButton";
import SimpleFooter from "@/components/landing/SimpleFooter";
import Header from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { getSafeStripeUrl } from "@/lib/externalUrls";
import { EMPTY_INQUIRY, type InquiryDraft } from "@/lib/inquiryDraft";
import { TEAM_CAT_SAMPLE } from "@/lib/sampleArtwork";

interface TeamPlan {
  readonly kind: EventInquiryKind;
  readonly name: string;
  readonly price: string;
  readonly cadence: string;
  readonly summary: string;
  readonly submitLabel: string;
  readonly checkoutUrl: string | null;
}

const TEAM_PLANS: ReadonlyArray<TeamPlan> = [
  {
    kind: "corporate_event",
    name: "Event Pass",
    price: "$149",
    cadence: "once",
    summary:
      "One 30–60 minute team session. Work-Safe strict moderation, up to 12 per room with more rooms on request, and a custom company deck.",
    submitLabel: "Request Event Pass Setup",
    checkoutUrl: getSafeStripeUrl(import.meta.env.VITE_STRIPE_TEAM_EVENT_URL),
  },
  {
    kind: "team_subscription",
    name: "Team Monthly",
    price: "$99",
    cadence: "/mo",
    summary:
      "For recurring team rituals. Unlimited monthly sessions, Work-Safe strict moderation, and saved company decks.",
    submitLabel: "Request Team Plan Setup",
    checkoutUrl: getSafeStripeUrl(import.meta.env.VITE_STRIPE_TEAM_MONTHLY_URL),
  },
  {
    kind: "venue_partner",
    name: "Venue & Agency Partner",
    price: "Custom",
    cadence: "",
    summary:
      "Multi-room all-hands for 13–500 people, trivia hosts, agencies, and white-label activations.",
    submitLabel: "Request Partner Demo",
    checkoutUrl: null,
  },
];

const SESSION_NOTES = [
  {
    lead: "Work-Safe moderation included.",
    detail: "Prompts are screened for NSFW content, slurs and profanity before anything is drawn.",
  },
  {
    lead: "Zero logins or IT installs.",
    detail: "Drop a link in the call or put the QR code on the conference TV.",
  },
  {
    lead: "Shareable Slack-ready recap.",
    detail: "One link with every winning image, ready for #general.",
  },
] as const;

const RECEIPT_LINES = [
  ["1× Event Pass", "$149.00"],
  ["Category", "Team Building / Morale"],
  ["Paid via", "Card / Invoice"],
] as const;

const FORM_COPY = {
  namePlaceholder: "Jordan Kim",
  emailLabel: "Work email",
  emailPlaceholder: "jordan@company.com",
  subjectLabel: "Company",
  subjectPlaceholder: "Acme Product & Engineering",
  notesLabel: "Themes, billing notes or questions (optional)",
  notesPlaceholder: "Q3 offsite on Zoom. We need a PDF invoice.",
} as const;

const HEADING_CLASS =
  "font-editorial text-4xl font-extrabold leading-none tracking-[-0.025em] md:text-5xl";

const TeamsPage = () => {
  const [plan, setPlan] = useState(TEAM_PLANS[0]);
  const [draft, setDraft] = useState(EMPTY_INQUIRY);
  const eventCheckoutUrl = TEAM_PLANS[0].checkoutUrl;

  const updateDraft = (patch: Partial<InquiryDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  return (
    <>
      <Helmet>
        <title>Corporate Team Events ($149) — Prompty</title>
        <meta
          name="description"
          content="A 30-minute AI party game for remote teams with Work-Safe moderation built in. No logins, no downloads, expensable receipt. $149 per event."
        />
      </Helmet>

      <Header />

      <main>
        <EditorialHero
          stem="The Q3 roadmap right after"
          ending="legal saw it."
          endingClassName="text-[#fece34]"
          ground="#14141f"
          className="text-paper"
          print={
            <figure className="-rotate-[2.5deg] rounded-[4px] bg-[#faf7f0] p-2.5 text-ink shadow-[0_1px_2px_oklch(0_0_0/0.3),0_18px_36px_-14px_oklch(0_0_0/0.5)]">
              <img
                src={TEAM_CAT_SAMPLE.src}
                alt={TEAM_CAT_SAMPLE.alt}
                width={1024}
                height={1024}
                decoding="async"
                className="aspect-square w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)]"
              />
              <figcaption className="-mb-2.5 flex h-10 items-center px-0.5 font-mono text-xs">
                WORK-SAFE · SAMPLE OUTPUT
              </figcaption>
            </figure>
          }
        >
          <p className="max-w-[40ch] text-lg font-medium leading-snug text-[#c8c7d4] sm:text-xl">
            A 30-minute remote team game with Work-Safe moderation built in. No logins, no
            downloads.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button
              asChild
              size="lg"
              className="bg-paper text-ink shadow-none hover:bg-white hover:brightness-100 focus-visible:outline-paper"
            >
              {eventCheckoutUrl ? (
                <a href={eventCheckoutUrl} target="_blank" rel="noopener noreferrer">
                  Book a team event — $149
                </a>
              ) : (
                <a href="#team-request" onClick={() => setPlan(TEAM_PLANS[0])}>
                  Book a team event — $149
                </a>
              )}
            </Button>
            <PracticeButton className="text-paper focus-visible:outline-paper">
              Play a free round first
            </PracticeButton>
          </div>

          <p className="mt-4 text-[15px] font-medium">
            Up to 12 per room (multi-room for 13–500). Expensable receipt.
          </p>
        </EditorialHero>

        <section
          id="team-pricing"
          aria-labelledby="pricing-heading"
          className="scroll-mt-14 border-t border-border"
        >
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <h2 id="pricing-heading" className={`${HEADING_CLASS} md:col-span-4`}>
              Pricing.
            </h2>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Team event plan"
                className="divide-y divide-border border-y border-border"
              >
                {TEAM_PLANS.map((option) => (
                  <div
                    key={option.kind}
                    data-testid={`team-tier-${option.kind}`}
                    className="relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-6 transition-[background-color] duration-150 ease-out hover:bg-muted/60 has-[:checked]:bg-muted has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring sm:gap-x-4 sm:px-5"
                  >
                    <input
                      type="radio"
                      name="team-plan"
                      value={option.kind}
                      checked={plan.kind === option.kind}
                      onChange={() => setPlan(option)}
                      aria-labelledby={`${option.kind}-name ${option.kind}-price`}
                      aria-describedby={`${option.kind}-summary`}
                      className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none focus:outline-none"
                    />
                    <span
                      aria-hidden="true"
                      className="size-4 translate-y-0.5 rounded-full border border-input peer-checked:border-[5px] peer-checked:border-foreground"
                    />
                    <span id={`${option.kind}-name`} className="text-xl font-semibold md:text-2xl">
                      {option.name}
                    </span>
                    <span
                      id={`${option.kind}-price`}
                      className="text-right font-mono text-xl font-medium tabular-nums md:text-2xl"
                    >
                      {option.price}
                      {option.cadence && (
                        <span className="text-sm text-muted-foreground"> {option.cadence}</span>
                      )}
                    </span>
                    <p
                      id={`${option.kind}-summary`}
                      className="col-span-2 col-start-2 mt-2 max-w-[56ch] text-pretty leading-snug text-muted-foreground"
                    >
                      {option.summary}
                    </p>
                  </div>
                ))}
              </div>
              <Button
                asChild
                variant="link"
                size="lg"
                className="mt-4 whitespace-normal px-0 font-sans font-semibold text-foreground underline decoration-2 underline-offset-[6px] hover:decoration-[3px]"
              >
                <a href="#team-request">Continue with {plan.name} →</a>
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="session-heading" className="border-t border-border">
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-12 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <div
              role="img"
              aria-label="Specimen receipt: Prompty Team Event, one Event Pass, $149.00, category Team Building / Morale, paid via card or invoice."
              className="self-start rounded-[4px] border border-border bg-[#faf7f0] p-6 font-mono text-xs leading-relaxed text-ink md:col-span-5"
            >
              <p className="text-center">SPECIMEN RECEIPT</p>
              <p className="mt-6 border-t border-dashed border-ink/40 pt-6 text-sm font-semibold">
                Prompty Team Event
              </p>
              <dl className="mt-4 space-y-2">
                {RECEIPT_LINES.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt>{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-6 flex justify-between border-t border-dashed border-ink/40 pt-6 text-sm font-semibold tabular-nums">
                <span>Total</span>
                <span>$149.00</span>
              </p>
            </div>
            <div className="md:col-span-7">
              <h2 id="session-heading" className={`${HEADING_CLASS} mb-10`}>
                How a team session runs.
              </h2>
              <NumberedList items={SESSION_NOTES} />
            </div>
          </div>
        </section>

        <section
          id="team-request"
          aria-labelledby="request-heading"
          className="scroll-mt-14 border-t border-border"
        >
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
            <div className="md:col-span-5">
              <h2 id="request-heading" className={HEADING_CLASS}>
                Book the session.
              </h2>
              <div className="mt-8 flex flex-wrap items-baseline justify-between gap-x-4 border-y border-border py-5">
                <p aria-live="polite" className="text-lg font-semibold">
                  {plan.name},{" "}
                  <span className="whitespace-nowrap font-mono font-medium tabular-nums">
                    {plan.price} {plan.cadence}
                  </span>
                </p>
                <a
                  href="#team-pricing"
                  className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Change plan
                </a>
              </div>
              <p className="mt-5 max-w-[40ch] text-lg leading-snug">
                Send the basics and we&apos;ll follow up by email with your setup details and
                invoice. The form doesn&apos;t charge you.
              </p>
              {plan.checkoutUrl && (
                <Button asChild variant="outline" size="lg" className="mt-6">
                  <a href={plan.checkoutUrl} target="_blank" rel="noopener noreferrer">
                    Pay {plan.price}
                    {plan.kind === "team_subscription" && plan.cadence} by card
                  </a>
                </Button>
              )}
              <p className="mt-6 text-muted-foreground">
                Planning a birthday or a wedding?{" "}
                <Link
                  to="/events"
                  className="inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Party kits, $49
                </Link>
              </p>
            </div>
            <div className="md:col-span-7">
              <InquiryForm
                idPrefix="team"
                kind={plan.kind}
                submitLabel={plan.submitLabel}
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

export default TeamsPage;
