import { useEffect } from "react";
import { Link } from "react-router-dom";
import HeroSection from "@/components/landing/HeroSection";
import HouseRulesSection from "@/components/landing/HouseRulesSection";
import LiveSampleVotingDemo from "@/components/landing/LiveSampleVotingDemo";
import SimpleFooter from "@/components/landing/SimpleFooter";
import Header from "@/components/layout/Header";
import { useTrackOnce } from "@/hooks/useAnalytics";
import { cn } from "@/lib/utils";

const PAGE_TITLE = "Prompty — An AI party game for up to 12 people";
const PAGE_DESCRIPTION =
  "Everyone finishes the same sentence. AI draws it. The room votes. Free to try, in your browser.";

const BUYER_BLOCKS = [
  {
    to: "/events",
    stem: "A photo of Maya right after",
    ending: "the 2am taco detour.",
    detail: "Custom inside-joke deck for birthdays, weddings & bachelorettes.",
    action: "Parties · $49 →",
    className:
      "bg-[#b8761c] text-ink focus-visible:outline-ink md:col-span-7 lg:pr-12 md:pl-[max(2rem,calc(50cqw-34rem))]",
    endingClassName: "text-white",
  },
  {
    to: "/teams",
    stem: "The Q3 roadmap after",
    ending: "legal saw it.",
    detail: "Work-safe moderation, zero logins, instant setup for remote teams.",
    action: "Work · $149 →",
    className:
      "bg-[#14141f] text-paper focus-visible:outline-paper md:col-span-5 lg:pl-12 md:pr-[max(2rem,calc(50cqw-34rem))]",
    endingClassName: "text-[#a9a9b8]",
  },
] as const;

const LandingPage = () => {
  useTrackOnce("landing_viewed");

  useEffect(() => {
    document.title = PAGE_TITLE;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", PAGE_DESCRIPTION);
  }, []);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Prompty",
    url: typeof window !== "undefined" ? window.location.origin : "",
    description: PAGE_DESCRIPTION,
  };

  return (
    <>
      <Header />
      <main>
        <HeroSection />
        <LiveSampleVotingDemo />
        <HouseRulesSection />
        <section aria-label="Parties and work" className="[container-type:inline-size]">
          <div className="grid grid-cols-1 md:grid-cols-12">
            {BUYER_BLOCKS.map((block) => (
              <Link
                key={block.to}
                to={block.to}
                className={cn(
                  "group flex flex-col px-5 py-14 focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-8 sm:px-8 md:min-h-[26rem] md:py-16",
                  block.className
                )}
              >
                <h2 className="font-editorial text-[clamp(2rem,4vw,3.25rem)] font-extrabold leading-[1.02] tracking-[-0.025em]">
                  {block.stem}{" "}
                  <span className={block.endingClassName}>{block.ending}</span>
                </h2>
                <p className="mt-6 max-w-[36ch] text-lg font-medium leading-snug">{block.detail}</p>
                <p className="mt-auto pt-10 text-lg font-semibold underline-offset-[6px] group-hover:underline">
                  {block.action}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <SimpleFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
};

export default LandingPage;
