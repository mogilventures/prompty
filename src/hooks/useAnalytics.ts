import { useCallback, useEffect } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { ClientEventName, EventProps } from "../../convex/lib/events";
import { getAttribution } from "@/lib/analytics";

interface TrackOptions {
  roomId?: string;
  props?: EventProps;
}

export function useTrackEvent() {
  const trackEvent = useMutation(api.analytics.trackEvent);

  return useCallback(
    (name: ClientEventName, { roomId, props }: TrackOptions = {}) => {
      trackEvent({
        name,
        attribution: getAttribution(),
        roomId: roomId as Id<"rooms"> | undefined,
        isInternal: import.meta.env.DEV,
        props,
      }).catch(() => undefined);
    },
    [trackEvent],
  );
}

const trackedThisPageLoad = new Set<string>();

export function useTrackOnce(
  name: ClientEventName,
  {
    enabled = true,
    dedupeKey = "",
    roomId,
    surface,
  }: {
    enabled?: boolean;
    dedupeKey?: string;
    roomId?: string;
    surface?: string;
  } = {},
) {
  const trackEvent = useTrackEvent();

  useEffect(() => {
    const key = `${name}:${surface ?? ""}:${roomId ?? ""}:${dedupeKey}`;
    if (!enabled || trackedThisPageLoad.has(key)) {
      return;
    }
    trackedThisPageLoad.add(key);
    trackEvent(name, { roomId, props: surface ? { surface } : undefined });
  }, [enabled, name, dedupeKey, roomId, surface, trackEvent]);
}
