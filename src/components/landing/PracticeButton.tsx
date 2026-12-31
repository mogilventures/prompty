import { Button, type ButtonProps } from "@/components/ui/button";
import { useSoloPlay } from "@/hooks/useSoloPlay";
import { cn } from "@/lib/utils";

export const PracticeButton = ({
  className,
  ...props
}: Omit<ButtonProps, "onClick" | "children">) => {
  const { startSoloGame, isStartingSolo } = useSoloPlay();

  return (
    <Button
      variant="link"
      size="lg"
      {...props}
      className={cn(
        "px-0 font-sans font-semibold underline decoration-2 underline-offset-[6px] hover:decoration-[3px]",
        className
      )}
      onClick={() => void startSoloGame()}
      aria-busy={isStartingSolo}
      disabled={isStartingSolo}
    >
      {isStartingSolo ? "Waking the bots..." : "Practice on bots"}
    </Button>
  );
};

export default PracticeButton;
