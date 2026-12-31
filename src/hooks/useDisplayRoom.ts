import { useQuery } from "convex/react";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { useSecondsLeft } from "./useSecondsLeft";

export function useDisplayRoom() {
  const { code = "" } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const state = useQuery(api.rooms.display.getDisplayRoomState, {
    code,
    token: searchParams.get("token") ?? "",
  });
  const secondsLeft = useSecondsLeft(state?.round?.phaseEndTime);

  return { state, secondsLeft };
}

export type DisplayState = NonNullable<ReturnType<typeof useDisplayRoom>["state"]>;
