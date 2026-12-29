export const CREATE_ROOM_INTENT = {
  guestHostPrompt: true,
  pendingAction: "create_room",
} as const;

interface AuthFlowState {
  from?: { pathname?: string; search?: string };
  pendingAction?: string;
}

function readAuthFlowState(state: unknown): AuthFlowState {
  return typeof state === "object" && state !== null ? state : {};
}

export function hasCreateRoomIntent(state: unknown): boolean {
  return (
    readAuthFlowState(state).pendingAction === CREATE_ROOM_INTENT.pendingAction
  );
}

export function resolvePostLogin(state: unknown): {
  to: string;
  state?: { pendingAction: string };
} {
  if (hasCreateRoomIntent(state)) {
    return {
      to: "/app/dashboard",
      state: { pendingAction: CREATE_ROOM_INTENT.pendingAction },
    };
  }
  const { from } = readAuthFlowState(state);
  return {
    to: from?.pathname
      ? `${from.pathname}${from.search ?? ""}`
      : "/app/dashboard",
  };
}
