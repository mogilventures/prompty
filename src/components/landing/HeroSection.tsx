import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "convex/react";
import { Crown, Gamepad2, Image, Loader2, Sparkles, Users, Zap } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import CreateRoomButton from "./CreateRoomButton";
import JoinRoomForm from "./JoinRoomForm";
import StatBadge from "./StatBadge";
import { Button } from "@/components/ui/button";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { SAMPLE_ARTWORK, SAMPLE_ROUND_PROMPT } from "@/lib/sampleArtwork";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const PRODUCT_HIGHLIGHTS = [
  {
    icon: Users,
    value: "2–12 Players",
    label: "party rooms with friends",
  },
  {
    icon: Sparkles,
    value: "Zero Downloads",
    label: "join by QR code in seconds",
  },
  {
    icon: Image,
    value: "Instant AI Art",
    label: "prompt, generate & vote",
  },
] as const;

const FEATURED_SAMPLE = SAMPLE_ARTWORK[0];

export const HeroSection = () => {
  const reduceMotion = useReducedMotion();
  const platformStats = useQuery(api.rooms.state.getPlatformStats);
  const { startSoloGame, isStartingSolo } = useSoloPlay();

  const hasMeaningfulStats = Boolean(
    platformStats &&
      (platformStats.gamesPlayed >= 500 ||
        platformStats.imagesGenerated >= 2500)
  );

  return (
    <section className="relative overflow-x-clip py-10 sm:py-14 lg:py-20">
      <div className="container mx-auto max-w-6xl px-4">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7 text-center lg:text-left">
            <motion.h1
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="font-display text-4xl sm:text-5xl lg:text-6xl leading-[1.08] tracking-tight text-balance text-foreground"
            >
              Turn your group&apos;s worst ideas into instant AI art
            </motion.h1>

            <motion.p
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.06, ease: EASE_OUT }}
              className="mt-4 max-w-xl mx-auto lg:mx-0 text-lg sm:text-xl text-muted-foreground leading-relaxed"
            >
              Everyone gets the same hilarious prompt, writes an unhinged scene, and votes on the best AI creation — right from their phone.
            </motion.p>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.1, ease: EASE_OUT }}
              className="mt-7 space-y-3 max-w-lg mx-auto lg:mx-0"
            >
              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  size="xl"
                  onClick={() => void startSoloGame()}
                  disabled={isStartingSolo}
                  data-testid="try-solo-now-button"
                  className="w-full sm:flex-1"
                >
                  {isStartingSolo ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Zap className="h-5 w-5" aria-hidden="true" />
                  )}
                  {isStartingSolo ? "Starting Match..." : "Play Solo — Free"}
                </Button>

                <div className="w-full sm:flex-1">
                  <CreateRoomButton size="xl" />
                </div>
              </div>

              <p className="text-sm text-muted-foreground">
                Instant 2-round solo match · Invite friends anytime
              </p>

              <div className="pt-2">
                <JoinRoomForm />
              </div>
            </motion.div>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, delay: 0.14, ease: EASE_OUT }}
              className="mt-5"
            >
              <a
                href="#live-demo"
                className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground hover:underline transition-colors duration-150"
              >
                Or vote on a 5-second sample round ↓
              </a>
            </motion.div>
          </div>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.26, delay: 0.12, ease: EASE_OUT }}
            className="lg:col-span-5"
          >
            <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-2 shadow-md">
              <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-muted">
                <img
                  src={FEATURED_SAMPLE.src}
                  alt={FEATURED_SAMPLE.alt}
                  width={512}
                  height={512}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-[oklch(0_0_0/0.1)] dark:outline-[oklch(1_0_0/0.1)]"
                />
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-highlight px-3 py-1 text-xs font-bold text-highlight-foreground shadow-sm">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  Round Winner
                </div>
              </div>
              <div className="px-2.5 pt-3 pb-2 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Prompt: {SAMPLE_ROUND_PROMPT}
                </p>
                <p className="font-display text-base sm:text-lg leading-snug text-foreground">
                  “{FEATURED_SAMPLE.caption}”
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-3 max-w-3xl mx-auto">
          {hasMeaningfulStats && platformStats ? (
            <>
              <StatBadge
                icon={Gamepad2}
                value={platformStats.gamesPlayed}
                label="games completed"
                delay={0.05}
              />
              <StatBadge
                icon={Image}
                value={platformStats.imagesGenerated}
                label="AI images created"
                delay={0.1}
              />
              <StatBadge
                icon={Users}
                value={
                  platformStats.activeRooms > 0
                    ? platformStats.activeRooms
                    : "2–12"
                }
                label={
                  platformStats.activeRooms > 0
                    ? "active rooms"
                    : "players per room"
                }
                delay={0.15}
              />
            </>
          ) : (
            PRODUCT_HIGHLIGHTS.map((item, index) => (
              <StatBadge
                key={item.value}
                icon={item.icon}
                value={item.value}
                label={item.label}
                delay={0.05 + index * 0.04}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
