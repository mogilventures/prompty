import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";

export function useDisplayRoom() {
  const { code = "" } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const state = useQuery(api.rooms.display.getDisplayRoomState, {
    code,
    token: searchParams.get("token") ?? "",
  });

  const phaseEndTime = state?.round?.phaseEndTime;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [phaseEndTime]);

  const secondsLeft = phaseEndTime ? Math.max(0, Math.ceil((phaseEndTime - now) / 1000)) : 0;

  return { state, secondsLeft };
}

export type DisplayState = NonNullable<ReturnType<typeof useDisplayRoom>["state"]>;
