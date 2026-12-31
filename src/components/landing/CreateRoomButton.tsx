import { Button, type ButtonProps } from "@/components/ui/button";
import { useInstantHostRoom } from "@/hooks/useHostIntent";

interface CreateRoomButtonProps extends Omit<ButtonProps, "onClick" | "children"> {
  surface: string;
}

export const CreateRoomButton = ({ surface, ...props }: CreateRoomButtonProps) => {
  const { startHostRoom, isCreatingRoom } = useInstantHostRoom(surface);

  return (
    <Button
      size="lg"
      {...props}
      onClick={() => void startHostRoom()}
      aria-busy={isCreatingRoom}
      disabled={isCreatingRoom}
    >
      {isCreatingRoom ? "Opening a room..." : "Start a room"}
    </Button>
  );
};

export default CreateRoomButton;
