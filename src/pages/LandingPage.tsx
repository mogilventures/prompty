import { useEffect } from "react";
import HeroSection from "@/components/landing/HeroSection";
import LiveSampleVotingDemo from "@/components/landing/LiveSampleVotingDemo";
import HowItWorksSection from "@/components/landing/HowItWorksSection";
import SimpleFooter from "@/components/landing/SimpleFooter";
import Header from "@/components/layout/Header";
import { useTrackOnce } from "@/hooks/useAnalytics";

const LandingPage = () => {
  useTrackOnce("landing_viewed");

  useEffect(() => {
    document.title = "Prompty — Multiplayer AI image game";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "Prompty: Generate hilarious AI images to match crazy prompts with friends or play solo against AI Gremlins instantly."
      );
    }
  }, []);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Prompty",
    url: typeof window !== "undefined" ? window.location.origin : "",
    description:
      "Generate hilarious AI images to match crazy prompts with friends or play solo against AI Gremlins.",
  };

  return (
    <>
      <Header />
      <main className="pt-16">
        <HeroSection />
        <LiveSampleVotingDemo />
        <HowItWorksSection />
        <SimpleFooter />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </main>
    </>
  );
};

export default LandingPage;
