import { Button } from "@/components/ui/8bit/button";
import { Loader2, Play } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useInstantHostRoom } from "@/hooks/useHostIntent";

export const CreateRoomButton = () => {
  const { isLoading } = useAuth();
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom("landing");
  const isBusy = isLoading || isCreatingRoom;

  return (
    <Button
      size="lg"
      onClick={() => void startHostRoom()}
      aria-label="Create Room"
      aria-busy={isBusy}
      className="w-full active:scale-[0.96] transition-transform duration-150 motion-reduce:transform-none"
      disabled={isBusy}
      data-testid="create-room-button"
    >
      {isCreatingRoom ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <Play aria-hidden="true" />
      )}
      {isCreatingRoom
        ? "Creating Room..."
        : isLoading
          ? "Loading..."
          : "Create Room"}
    </Button>
  );
};

export default CreateRoomButton;
