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
    document.title = "Prompty — Multiplayer AI image party game";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "Turn your group's worst ideas into instant AI art. Play a free solo round or host a party room with friends in seconds."
      );
    }
  }, []);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Prompty",
    url: typeof window !== "undefined" ? window.location.origin : "",
    description:
      "Turn your group's worst ideas into instant AI art. Play solo or host a party room with friends in seconds.",
  };

  return (
    <>
      <Header />
      <main>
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
