import { useQuery } from "convex/react";
import NumberedList from "./NumberedList";
import { api } from "../../../convex/_generated/api";

const HOUSE_RULES = [
  { lead: "Two to twelve people. One room code. Everyone plays on their phone." },
  { lead: "Everyone gets the same half of a sentence. Sixty seconds to finish it." },
  { lead: "AI draws every answer at once. The room votes on the funniest one." },
] as const;

export const HouseRulesSection = () => {
  const stats = useQuery(api.rooms.state.getPlatformStats);
  const hasMeaningfulStats =
    stats && (stats.gamesPlayed >= 500 || stats.imagesGenerated >= 2500);

  return (
    <section aria-labelledby="house-rules-heading" className="border-t border-border">
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 py-16 sm:px-8 md:grid-cols-12 md:py-24">
        <h2
          id="house-rules-heading"
          className="font-editorial text-4xl font-extrabold leading-none tracking-[-0.025em] md:col-span-4 md:text-5xl"
        >
          House rules.
        </h2>
        <div className="md:col-span-8">
          <NumberedList items={HOUSE_RULES} />
          {hasMeaningfulStats && (
            <p className="mt-10 font-mono text-sm text-muted-foreground">
              {stats.imagesGenerated.toLocaleString()} pictures so far. Nobody needed any of them.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default HouseRulesSection;
