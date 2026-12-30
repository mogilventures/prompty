import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useConvexAuth, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import {
  GUEST_HOST_DEFAULT_NAME,
  GUEST_HOST_DEFAULT_ROOM_NAME,
} from "../../convex/lib/constants";
import { useTrackEvent } from "@/hooks/useAnalytics";
import { useAuth } from "@/hooks/useAuth";
import { getAttribution } from "@/lib/analytics";
import { CREATE_ROOM_INTENT } from "@/lib/postLogin";

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError && typeof error.data === "string") {
    return error.data;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function useHostIntent(surface: string) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const trackEvent = useTrackEvent();
  const isHostAccount = user != null && !user.isAnonymous;

  return useCallback(() => {
    trackEvent("host_intent", { props: { surface } });
    navigate(isHostAccount ? "/app/dashboard" : "/login", {
      state: CREATE_ROOM_INTENT,
    });
  }, [isHostAccount, navigate, surface, trackEvent]);
}

export function useInstantHostRoom(surface: string) {
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();
  const convexAuth = useConvexAuth();
  const { signIn } = useAuthActions();
  const trackEvent = useTrackEvent();
  const setupGuestProfile = useMutation(api.users.setupGuestProfile);
  const createGuestMultiplayerRoom = useMutation(
    api.rooms.create.createGuestMultiplayerRoom,
  );

  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [pendingGuestLaunch, setPendingGuestLaunch] = useState(false);
  const executingPendingRef = useRef(false);
  const anonymousSignInInFlightRef = useRef(false);

  const isAuthResolving = authLoading || convexAuth.isLoading;
  const isHostAccount = user != null && !user.isAnonymous;

  const launchGuestRoom = useCallback(
    async (currentDisplayName?: string) => {
      try {
        if (!currentDisplayName?.trim()) {
          await setupGuestProfile({ displayName: GUEST_HOST_DEFAULT_NAME });
        }

        const result = await createGuestMultiplayerRoom({
          name: GUEST_HOST_DEFAULT_ROOM_NAME,
          displayName: currentDisplayName?.trim() || GUEST_HOST_DEFAULT_NAME,
          attribution: getAttribution(),
        });

        toast.success(
          result.resumed
            ? "Returned to your active guest room!"
            : "Room ready! Share the code or QR with friends.",
        );
        navigate(`/room/${result.roomId}`);
      } catch (error: unknown) {
        if (error instanceof ConvexError) {
          toast.info(
            getErrorMessage(
              error,
              "Sign in with email to host more games.",
            ),
          );
          navigate("/login", { state: CREATE_ROOM_INTENT });
          return;
        }
        toast.error(
          getErrorMessage(error, "Could not create a room right now."),
        );
      } finally {
        setIsCreatingRoom(false);
        executingPendingRef.current = false;
        anonymousSignInInFlightRef.current = false;
      }
    },
    [createGuestMultiplayerRoom, navigate, setupGuestProfile],
  );

  useEffect(() => {
    if (!pendingGuestLaunch || executingPendingRef.current || isAuthResolving) {
      return;
    }

    if (convexAuth.isAuthenticated && user) {
      executingPendingRef.current = true;
      setPendingGuestLaunch(false);
      if (!user.isAnonymous) {
        setIsCreatingRoom(false);
        executingPendingRef.current = false;
        navigate("/app/dashboard", { state: CREATE_ROOM_INTENT });
        return;
      }
      void launchGuestRoom(user.displayName);
      return;
    }

    if (!convexAuth.isAuthenticated && !anonymousSignInInFlightRef.current) {
      anonymousSignInInFlightRef.current = true;
      void signIn("anonymous").catch((error: unknown) => {
        anonymousSignInInFlightRef.current = false;
        setPendingGuestLaunch(false);
        setIsCreatingRoom(false);
        toast.error(
          getErrorMessage(error, "Could not start an instant guest session."),
        );
      });
    }
  }, [
    pendingGuestLaunch,
    isAuthResolving,
    convexAuth.isAuthenticated,
    user,
    launchGuestRoom,
    navigate,
    signIn,
  ]);

  const startHostRoom = useCallback(async () => {
    if (isCreatingRoom) return;
    trackEvent("host_intent", { props: { surface } });

    if (!isAuthResolving && isHostAccount) {
      navigate("/app/dashboard", { state: CREATE_ROOM_INTENT });
      return;
    }

    setIsCreatingRoom(true);

    if (!isAuthResolving && convexAuth.isAuthenticated && user?.isAnonymous) {
      await launchGuestRoom(user.displayName);
      return;
    }

    if (isAuthResolving || convexAuth.isAuthenticated) {
      setPendingGuestLaunch(true);
      return;
    }

    try {
      anonymousSignInInFlightRef.current = true;
      setPendingGuestLaunch(true);
      await signIn("anonymous");
    } catch (error: unknown) {
      anonymousSignInInFlightRef.current = false;
      setPendingGuestLaunch(false);
      setIsCreatingRoom(false);
      toast.error(
        getErrorMessage(error, "Could not start an instant guest session."),
      );
    }
  }, [
    isCreatingRoom,
    trackEvent,
    surface,
    isAuthResolving,
    isHostAccount,
    navigate,
    convexAuth.isAuthenticated,
    user,
    launchGuestRoom,
    signIn,
  ]);

  return {
    startHostRoom,
    isCreatingRoom,
  };
}
