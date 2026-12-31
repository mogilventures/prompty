import { useCallback, useState } from "react";
import { Input } from "@/components/ui/input";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getAttribution } from "@/lib/analytics";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { toast } from "sonner";
import UsernameDialog from "@/components/auth/UsernameDialog";
import { cn } from "@/lib/utils";

const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;
const DEFAULT_ERROR_MESSAGE = "Unable to join room. Please try again.";

export const RoomJoinBar = () => {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [showNameModal, setShowNameModal] = useState(false);
  const { user, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const updateUsername = useMutation(api.users.updateUsername);
  const joinRoom = useMutation(api.rooms.join.joinRoom);

  const navigateToRoom = useCallback(
    (roomId: string) => {
      navigate(`/room/${roomId}`);
      toast.success("Joined room successfully!", {
        description: "Welcome to the game room.",
      });
    },
    [navigate]
  );

  const getErrorMessage = useCallback((backendError: string): string => {
    if (backendError.includes("Room not found")) {
      return "Room not found. Check the 6-character code and try again.";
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
    if (
      backendError.includes("complete onboarding") ||
      backendError.includes("set a nickname")
    ) {
      return "Please complete your profile setup first.";
    }
    return DEFAULT_ERROR_MESSAGE;
  }, []);

  const handleJoin = useCallback(async () => {
    setError(null);

    const normalizedCode = code.toUpperCase();

    if (!ROOM_CODE_REGEX.test(normalizedCode)) {
      setError(`Enter a ${ROOM_CODE_LENGTH}-character room code.`);
      return;
    }

    if (
      !isAuthenticated ||
      (user?.isAnonymous && (!user.onboardingCompleted || !user.displayName))
    ) {
      navigate(`/join/${normalizedCode}`);
      return;
    }

    if (user && !user.isAnonymous && !user.username) {
      setShowNameModal(true);
      return;
    }

    setIsJoining(true);

    try {
      const result = await joinRoom({
        code: normalizedCode,
        attribution: getAttribution(),
      });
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
  }, [
    code,
    isAuthenticated,
    user,
    navigate,
    navigateToRoom,
    joinRoom,
    getErrorMessage,
  ]);

  const handleNameSubmit = useCallback(
    async (name: string) => {
      try {
        await updateUsername({ username: name });
        setShowNameModal(false);

        try {
          const result = await joinRoom({
            code: code.toUpperCase(),
            attribution: getAttribution(),
          });
          if (result.success && result.roomId) {
            navigateToRoom(result.roomId);
          }
        } catch (joinError: unknown) {
          const errorMessage =
            joinError instanceof Error
              ? joinError.message
              : DEFAULT_ERROR_MESSAGE;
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
  const shouldShowError = Boolean(error && code.length === ROOM_CODE_LENGTH);

  return (
    <>
      <form
        className="flex w-full flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void handleJoin();
        }}
      >
        <div
          className={cn(
            "flex w-full items-stretch overflow-hidden rounded-lg border border-ink bg-paper text-ink",
            "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
          )}
        >
          <Input
            aria-label="Room code"
            aria-describedby={shouldShowError ? "join-error" : undefined}
            aria-invalid={shouldShowError}
            placeholder="Room code"
            autoComplete="off"
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            onChange={(e) => {
              const next = e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, ROOM_CODE_LENGTH);
              setCode(next);
              if (error) setError(null);
            }}
            className={cn(
              "min-w-0 flex-1 rounded-none border-0 bg-transparent px-4 text-ink focus-visible:outline-none md:text-base",
              "placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink/70",
              code.length > 0 && "font-mono uppercase tracking-[0.14em]"
            )}
            disabled={isFormDisabled}
          />
          <button
            type="submit"
            aria-label="Join room with code"
            disabled={isFormDisabled || code.length !== ROOM_CODE_LENGTH}
            className="min-h-11 shrink-0 border-l border-ink/25 px-5 font-display transition-[background-color,color] duration-150 ease-out focus-visible:underline focus-visible:outline-none enabled:bg-ink enabled:text-paper disabled:cursor-not-allowed disabled:text-ink/70"
          >
            {isJoining ? "Joining..." : "Join"}
          </button>
        </div>

        {shouldShowError && (
          <p
            id="join-error"
            role="alert"
            className="rounded-lg bg-paper px-4 py-2.5 text-sm font-medium text-[#a3170f]"
          >
            {error}
          </p>
        )}
      </form>
      <UsernameDialog
        open={showNameModal}
        onSubmit={handleNameSubmit}
        onClose={handleNameClose}
      />
    </>
  );
};

export default RoomJoinBar;
