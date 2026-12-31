import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

const HOUSE_RULES = [
  "Two to twelve people. One room code. Everyone plays on their phone.",
  "Everyone gets the same half of a sentence. Sixty seconds to finish it.",
  "AI draws every answer at once. The room votes on the funniest one.",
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
          <ol className="divide-y divide-border">
            {HOUSE_RULES.map((rule, index) => (
              <li
                key={rule}
                className="grid grid-cols-[2.5rem_1fr] items-baseline gap-x-4 py-6 first:pt-0 last:pb-0 sm:grid-cols-[4rem_1fr]"
              >
                <span aria-hidden="true" className="font-mono text-sm text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <p className="text-pretty text-xl font-medium leading-snug md:text-2xl">{rule}</p>
              </li>
            ))}
          </ol>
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
