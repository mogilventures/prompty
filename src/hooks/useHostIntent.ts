import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTrackEvent } from "@/hooks/useAnalytics";
import { useAuth } from "@/hooks/useAuth";
import { CREATE_ROOM_INTENT } from "@/lib/postLogin";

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
