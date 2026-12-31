import { Button, type ButtonProps } from "@/components/ui/button";
import { Loader2, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useInstantHostRoom } from "@/hooks/useHostIntent";
import { cn } from "@/lib/utils";

interface CreateRoomButtonProps {
  size?: ButtonProps["size"];
  className?: string;
}

export const CreateRoomButton = ({
  size = "lg",
  className,
}: CreateRoomButtonProps) => {
  const { isLoading } = useAuth();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("landing");
  const isBusy = isLoading || isCreatingRoom;

  return (
    <Button
      variant="secondary"
      size={size}
      onClick={() => void startHostRoom()}
      aria-label="Host a Room"
      aria-busy={isBusy}
      className={cn("w-full", className)}
      disabled={isBusy}
      data-testid="create-room-button"
    >
      {isCreatingRoom ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <Users aria-hidden="true" />
      )}
      {isCreatingRoom
        ? "Creating Room..."
        : isLoading
          ? "Loading..."
          : "Host a Room"}
    </Button>
  );
};

export default CreateRoomButton;
