import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "convex/react";
import { Bot, Gamepad2, Image, Loader2, Sparkles, Users, Zap } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import CreateRoomButton from "./CreateRoomButton";
import JoinRoomForm from "./JoinRoomForm";
import TypewriterText from "@/components/animation/TypewriterText";
import StatBadge from "./StatBadge";
import PixelDecoration from "./PixelDecoration";
import { Button } from "@/components/ui/8bit/button";
import { useSoloPlay } from "@/hooks/useSoloPlay";

const PRODUCT_HIGHLIGHTS = [
  {
    icon: Users,
    value: "2–12 Players",
    label: "party rooms with friends",
  },
  {
    icon: Sparkles,
    value: "Room Codes",
    label: "create & share in seconds",
  },
  {
    icon: Image,
    value: "Instant AI Art",
    label: "prompt, generate & vote",
  },
] as const;

export const HeroSection = () => {
  const reduceMotion = useReducedMotion();
  const platformStats = useQuery(api.rooms.state.getPlatformStats);
  const { startSoloGame, isStartingSolo } = useSoloPlay();

  const hasMeaningfulStats = Boolean(
    platformStats &&
      (platformStats.gamesPlayed >= 10 || platformStats.imagesGenerated >= 25)
  );

  return (
    <header className="relative flex min-h-[92vh] items-center justify-center overflow-hidden">
      {/* Gradient background */}
      <div
        className="absolute inset-0 bg-gradient-to-b from-[hsl(var(--hero-start))] to-[hsl(var(--hero-end))]"
        aria-hidden="true"
      />

      {/* Checker overlay */}
      <div className="absolute inset-0 bg-checker opacity-10" aria-hidden="true" />

      {/* Floating pixel decorations */}
      <PixelDecoration
        shape="star"
        size="lg"
        color="primary"
        floatSpeed="slow"
        delay={0}
        className="absolute top-[15%] left-[8%] opacity-60"
      />
      <PixelDecoration
        shape="diamond"
        size="md"
        color="accent"
        floatSpeed="medium"
        delay={0.1}
        className="absolute top-[25%] right-[12%] opacity-50"
      />
      <PixelDecoration
        shape="heart"
        size="sm"
        color="primary"
        floatSpeed="fast"
        delay={0.15}
        className="absolute bottom-[30%] left-[5%] opacity-40"
      />
      <PixelDecoration
        shape="square"
        size="md"
        color="muted"
        floatSpeed="slow"
        delay={0.05}
        className="absolute top-[40%] right-[6%] opacity-30"
      />
      <PixelDecoration
        shape="cross"
        size="sm"
        color="accent"
        floatSpeed="medium"
        delay={0.2}
        className="absolute bottom-[20%] right-[15%] opacity-50"
      />
      <PixelDecoration
        shape="star"
        size="sm"
        color="primary"
        floatSpeed="fast"
        delay={0.12}
        className="absolute top-[60%] left-[15%] opacity-35"
      />

      {/* Main content */}
      <div className="relative z-10 container mx-auto px-4 py-16 text-center">
        {/* Title - hero reveal animation */}
        <motion.h1
          initial={reduceMotion ? undefined : { opacity: 0, y: 30, scale: 0.95, filter: "blur(4px)" }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.8, delay: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="font-display text-4xl sm:text-5xl md:text-6xl lg:text-7xl leading-tight motion-reduce:opacity-100 motion-reduce:transform-none"
        >
          <TypewriterText text="Prompty" delay={reduceMotion ? 0 : 0.3} />
        </motion.h1>

        {/* Subtitle */}
        <motion.p
          initial={reduceMotion ? undefined : { opacity: 0, y: 15 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.8, ease: "easeOut" }}
          className="mx-auto mt-6 max-w-2xl text-lg md:text-xl lg:text-2xl text-muted-foreground motion-reduce:opacity-100 motion-reduce:transform-none"
        >
          Generate hilarious AI images to match crazy prompts with friends
        </motion.p>

        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.9, ease: [0.23, 1, 0.32, 1] }}
          className="mx-auto mt-10 flex w-full max-w-3xl flex-col gap-4 motion-reduce:opacity-100 motion-reduce:transform-none"
        >
          <div className="flex flex-col items-center gap-2">
            <Button
              size="xl"
              variant="neon"
              onClick={() => void startSoloGame()}
              disabled={isStartingSolo}
              data-testid="try-solo-now-button"
              className="w-full sm:w-auto sm:min-w-[320px] active:scale-[0.96] transition-transform duration-150"
            >
              {isStartingSolo ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="mr-2 h-5 w-5" aria-hidden="true" />
              )}
              {isStartingSolo
                ? "Summoning AI Gremlins..."
                : "Try Solo Now (No Signup)"}
            </Button>
            <p className="text-xs font-mono text-muted-foreground inline-flex items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Instant 2-round match vs visibly-labeled AI Gremlins · Share the code to hot-swap friends in
            </p>
          </div>

          <div className="flex w-full flex-col items-stretch gap-4 md:flex-row md:items-start">
            <div className="flex-1 flex items-center gap-2">
              <span className="hidden dark:inline-block text-foreground crt-glow select-none">&gt;</span>
              <CreateRoomButton />
            </div>
            <div className="flex-1 flex items-center gap-2">
              <span className="hidden dark:inline-block text-foreground crt-glow select-none">&gt;</span>
              <JoinRoomForm />
            </div>
          </div>
        </motion.div>

        <motion.a
          href="#live-demo"
          initial={reduceMotion ? undefined : { opacity: 0 }}
          animate={reduceMotion ? undefined : { opacity: 1 }}
          transition={{ duration: 0.3, delay: 1.1, ease: [0.23, 1, 0.32, 1] }}
          className="mt-7 inline-block text-base text-muted-foreground hover:text-foreground hover:underline transition-colors motion-reduce:opacity-100"
        >
          Or vote on a 5-second sample round ↓
        </motion.a>

        {/* Live stats (when meaningful) or honest product highlights */}
        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-3 max-w-2xl mx-auto">
          {hasMeaningfulStats && platformStats ? (
            <>
              <StatBadge
                icon={Gamepad2}
                value={platformStats.gamesPlayed}
                label="games completed"
                delay={0.35}
              />
              <StatBadge
                icon={Image}
                value={platformStats.imagesGenerated}
                label="AI images created"
                delay={0.42}
              />
              <StatBadge
                icon={Users}
                value={platformStats.activeRooms > 0 ? platformStats.activeRooms : "2–12"}
                label={platformStats.activeRooms > 0 ? "active rooms" : "players per room"}
                delay={0.49}
              />
            </>
          ) : (
            PRODUCT_HIGHLIGHTS.map((item, index) => (
              <StatBadge
                key={item.value}
                icon={item.icon}
                value={item.value}
                label={item.label}
                delay={0.35 + index * 0.07}
              />
            ))
          )}
        </div>
      </div>
    </header>
  );
};

export default HeroSection;
