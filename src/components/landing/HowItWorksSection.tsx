import { motion, useReducedMotion } from "framer-motion";
import { Loader2, Users, Sparkles, Trophy, Zap } from "lucide-react";
import StepCard from "./StepCard";
import { Button } from "@/components/ui/button";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { useInstantHostRoom } from "@/hooks/useHostIntent";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const steps = [
  {
    icon: Users,
    title: "Create or Join",
    description: "Start a room or scan the QR code — zero downloads",
  },
  {
    icon: Sparkles,
    title: "Generate Images",
    description: "Write a funny scene to match the prompt and watch AI draw it",
  },
  {
    icon: Trophy,
    title: "Vote & Win",
    description: "Everyone votes on the funniest creation to crown the round winner",
  },
] as const;

export const HowItWorksSection = () => {
  const reduceMotion = useReducedMotion();
  const { startSoloGame, isStartingSolo } = useSoloPlay();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("how_it_works");

  return (
    <section id="how-it-works" className="relative py-16 md:py-24">
      <div className="absolute inset-0 bg-muted/30" aria-hidden="true" />

      <div className="relative container mx-auto max-w-6xl px-4">
        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
          whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="text-center mb-12 md:mb-14 motion-reduce:opacity-100 motion-reduce:transform-none"
        >
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl">
            Ready to laugh?
          </h2>
          <p className="mt-3 text-lg md:text-xl text-muted-foreground">
            Three simple steps to party time
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-6">
          {steps.map((step, index) => (
            <StepCard
              key={step.title}
              stepNumber={index + 1}
              icon={step.icon}
              title={step.title}
              description={step.description}
              delay={index * 0.08}
              showConnector={index < steps.length - 1}
            />
          ))}
        </div>

        <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            size="xl"
            onClick={() => void startSoloGame()}
            disabled={isStartingSolo}
            className="w-full sm:w-auto"
          >
            {isStartingSolo ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="h-5 w-5" aria-hidden="true" />
            )}
            {isStartingSolo ? "Starting Match..." : "Play Solo — Free"}
          </Button>
          <Button
            size="xl"
            variant="secondary"
            onClick={() => void startHostRoom()}
            disabled={isCreatingRoom}
            className="w-full sm:w-auto"
          >
            {isCreatingRoom ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Users className="h-5 w-5" aria-hidden="true" />
            )}
            {isCreatingRoom ? "Creating Room..." : "Host a Room"}
          </Button>
        </div>
      </div>
    </section>
  );
};

export default HowItWorksSection;
