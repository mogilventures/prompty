import { Button } from "@/components/ui/8bit/button";
import { Play } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useHostIntent } from "@/hooks/useHostIntent";

export const CreateRoomButton = () => {
  const { isLoading } = useAuth();
  const handleHostIntent = useHostIntent("landing");

  return (
    <Button
      size="lg"
      onClick={handleHostIntent}
      aria-label="Create Room"
      className="w-full hover-scale motion-reduce:transform-none"
      disabled={isLoading}
    >
      <Play />
      {isLoading ? "Loading..." : "Create Room"}
    </Button>
  );
};

export default CreateRoomButton;
