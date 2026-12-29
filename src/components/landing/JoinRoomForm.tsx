import { useCallback, useState } from "react";
import { Input } from "@/components/ui/8bit/input";
import { Button } from "@/components/ui/8bit/button";
import { LogIn, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getAttribution } from "@/lib/analytics";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useToast } from "@/hooks/useToast";
import UsernameDialog from "@/components/auth/UsernameDialog";

// Constants
const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;
const DEFAULT_ERROR_MESSAGE = "Unable to join room. Please try again.";

export const JoinRoomForm = () => {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [showNameModal, setShowNameModal] = useState(false);
  const { user, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const updateUsername = useMutation(api.users.updateUsername);
  const joinRoom = useMutation(api.rooms.join.joinRoom);

  const navigateToRoom = useCallback((roomId: string) => {
    navigate(`/room/${roomId}`);
    toast({
      title: "Joined room successfully!",
      description: "Welcome to the game room.",
    });
  }, [navigate, toast]);

  // Helper function to provide user-friendly error messages
  const getErrorMessage = useCallback((backendError: string): string => {
    if (backendError.includes("Room not found")) {
      return "Room not found. Please check the code and try again.";
    }
    if (backendError.includes("Room is full")) {
      return "This room is full. Try joining a different room.";
    }
    if (backendError.includes("Game already started")) {
      return "This game has already started and doesn't allow late joining.";
    }
    if (backendError.includes("Game has ended")) {
      return "This game has already ended. Please join a different room.";
    }
    if (backendError.includes("kicked from this room")) {
      return "You have been removed from this room and cannot rejoin.";
    }
    if (backendError.includes("Not authenticated")) {
      return "Authentication required. Please try again.";
    }
    if (backendError.includes("complete onboarding") || backendError.includes("set a nickname")) {
      return "Please complete your profile setup first.";
    }
    // Generic fallback
    return DEFAULT_ERROR_MESSAGE;
  }, []);

  const handleJoin = useCallback(async () => {
    // Reset error state
    setError(null);

    const normalizedCode = code.toUpperCase();

    // Validate room code format
    if (!ROOM_CODE_REGEX.test(normalizedCode)) {
      setError(`Please enter a valid ${ROOM_CODE_LENGTH}-character room code`);
      return;
    }

    // Send unauthenticated players (or guests without a nickname) straight to
    // the frictionless guest join page instead of the email login wall.
    if (!isAuthenticated || (user?.isAnonymous && (!user.onboardingCompleted || !user.displayName))) {
      navigate(`/join/${normalizedCode}`);
      return;
    }

    // Authenticated host without a username still completes username setup
    if (user && !user.isAnonymous && !user.username) {
      setShowNameModal(true);
      return;
    }

    setIsJoining(true);

    try {
      const result = await joinRoom({ code: normalizedCode, attribution: getAttribution() });
      if (result.success && result.roomId) {
        navigateToRoom(result.roomId);
      }
    } catch (joinError: unknown) {
      const errorMessage =
        joinError instanceof Error ? joinError.message : DEFAULT_ERROR_MESSAGE;
      setError(getErrorMessage(errorMessage));
    } finally {
      setIsJoining(false);
    }
  }, [code, isAuthenticated, user, navigate, navigateToRoom, joinRoom, getErrorMessage]);

  const handleNameSubmit = useCallback(
    async (name: string) => {
      try {
        await updateUsername({ username: name });
        setShowNameModal(false);

        try {
          const result = await joinRoom({ code: code.toUpperCase(), attribution: getAttribution() });
          if (result.success && result.roomId) {
            navigateToRoom(result.roomId);
          }
        } catch (joinError: unknown) {
          const errorMessage =
            joinError instanceof Error ? joinError.message : DEFAULT_ERROR_MESSAGE;
          setError(getErrorMessage(errorMessage));
        }
      } catch (err) {
        console.error("Failed to update username:", err);
      }
    },
    [code, updateUsername, navigateToRoom, joinRoom, getErrorMessage]
  );

  const handleNameClose = useCallback(() => {
    setShowNameModal(false);
  }, []);

  const isFormDisabled = isLoading || isJoining;
  const shouldShowError = error && code.length === ROOM_CODE_LENGTH;

  return (
    <>
      <form
        className="flex w-full flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handleJoin();
        }}
      >
        <div className="flex w-full items-center gap-2">
          <Input
            aria-label="Room code"
            aria-describedby={shouldShowError ? "join-error" : undefined}
            aria-invalid={shouldShowError}
            placeholder="ROOM CODE"
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            onChange={(e) => {
              const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, ROOM_CODE_LENGTH);
              setCode(next);
              if (error) setError(null);
            }}
            className={`flex-1 min-w-0 px-3 h-11 text-center tracking-[0.1em] uppercase ${
              shouldShowError ? "border-destructive focus:border-destructive" : ""
            }`}
            disabled={isFormDisabled}
          />
          <Button
            type="submit"
            variant="outline"
            size="lg"
            aria-label="Join room with code"
            disabled={isFormDisabled || code.length !== ROOM_CODE_LENGTH}
          >
            {isJoining ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Joining...
              </>
            ) : (
              <>
                <LogIn />
                {isLoading ? "Loading..." : "Join"}
              </>
            )}
          </Button>
        </div>

        {/* Error message display */}
        {shouldShowError && (
          <div
            id="join-error"
            role="alert"
            className="text-sm text-destructive px-2 py-1 rounded bg-destructive/10 border border-destructive/20"
          >
            {error}
          </div>
        )}

        {/* Help text */}
        <div className="text-sm text-muted-foreground text-center px-2">
          Enter a {ROOM_CODE_LENGTH}-character room code to join an existing game
        </div>
      </form>
      <UsernameDialog open={showNameModal} onSubmit={handleNameSubmit} onClose={handleNameClose} />
    </>
  );
};

export default JoinRoomForm;
