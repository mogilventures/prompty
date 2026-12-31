import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useConvexAuth, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { getAttribution } from "@/lib/analytics";
import { useAuth } from "./useAuth";

export interface StartSoloOptions {
  readonly categories?: string[];
  readonly botCount?: number;
  readonly autoStart?: boolean;
}

const GUEST_SOLO_LIMIT_PHRASE = "already played your free guest solo game";

function getSoloErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError && typeof error.data === "string") {
    return error.data;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function useSoloPlay() {
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();
  const convexAuth = useConvexAuth();
  const { signIn } = useAuthActions();
  const createSoloRoom = useMutation(api.rooms.create.createSoloRoom);

  const [isStartingSolo, setIsStartingSolo] = useState(false);
  const [pendingOptions, setPendingOptions] = useState<StartSoloOptions | null>(
    null
  );
  const executingPendingRef = useRef(false);
  const anonymousSignInInFlightRef = useRef(false);

  const isAuthResolving = authLoading || convexAuth.isLoading;

  const launchSoloRoom = useCallback(
    async (options: StartSoloOptions) => {
      try {
        const result = await createSoloRoom({
          ...(options.categories && options.categories.length > 0
            ? { categories: options.categories }
            : {}),
          ...(options.botCount !== undefined
            ? { botCount: options.botCount }
            : {}),
          autoStart: options.autoStart !== false,
          attribution: getAttribution(),
        });

        const destination = result.autoStarted
          ? `/play/${result.roomId}`
          : `/room/${result.roomId}`;
        toast.success("Solo match ready! Jump in and write your prompt.");
        navigate(destination);
      } catch (error: unknown) {
        const message = getSoloErrorMessage(
          error,
          "Could not start solo game right now."
        );
        if (message.toLowerCase().includes(GUEST_SOLO_LIMIT_PHRASE)) {
          navigate("/login", {
            state: {
              soloLimitReached: true,
              guestHostPrompt: true,
            },
          });
          return;
        }
        toast.error(message);
      } finally {
        setIsStartingSolo(false);
        executingPendingRef.current = false;
        anonymousSignInInFlightRef.current = false;
      }
    },
    [createSoloRoom, navigate]
  );

  useEffect(() => {
    if (!pendingOptions || executingPendingRef.current || isAuthResolving) {
      return;
    }

    if (convexAuth.isAuthenticated && user) {
      executingPendingRef.current = true;
      const options = pendingOptions;
      setPendingOptions(null);
      void launchSoloRoom(options);
      return;
    }

    if (!convexAuth.isAuthenticated && !anonymousSignInInFlightRef.current) {
      anonymousSignInInFlightRef.current = true;
      void signIn("anonymous").catch((error: unknown) => {
        anonymousSignInInFlightRef.current = false;
        setPendingOptions(null);
        setIsStartingSolo(false);
        toast.error(
          getSoloErrorMessage(
            error,
            "Could not start an instant guest session."
          )
        );
      });
    }
  }, [
    pendingOptions,
    isAuthResolving,
    convexAuth.isAuthenticated,
    user,
    launchSoloRoom,
    signIn,
  ]);

  const startSoloGame = useCallback(
    async (options: StartSoloOptions = {}) => {
      if (isStartingSolo) return;
      setIsStartingSolo(true);

      if (!isAuthResolving && convexAuth.isAuthenticated && user) {
        await launchSoloRoom(options);
        return;
      }

      if (isAuthResolving || convexAuth.isAuthenticated) {
        setPendingOptions(options);
        return;
      }

      try {
        anonymousSignInInFlightRef.current = true;
        setPendingOptions(options);
        await signIn("anonymous");
      } catch (error: unknown) {
        anonymousSignInInFlightRef.current = false;
        setPendingOptions(null);
        setIsStartingSolo(false);
        toast.error(
          getSoloErrorMessage(
            error,
            "Could not start an instant guest session."
          )
        );
      }
    },
    [
      isStartingSolo,
      isAuthResolving,
      convexAuth.isAuthenticated,
      user,
      launchSoloRoom,
      signIn,
    ]
  );

  return {
    startSoloGame,
    isStartingSolo,
  };
}
