import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { E2E_ENDPOINTS_ENV_VAR } from "./e2eHttpGuard";

export type ServerEventName =
  | "room_created"
  | "player_joined"
  | "game_started"
  | "round_completed"
  | "game_completed"
  | "rematch_started"
  | "quota_blocked"
  | "checkout_started"
  | "purchase";

export const clientEventNameValidator = v.union(
  v.literal("landing_viewed"),
  v.literal("host_intent"),
  v.literal("invite_shared"),
  v.literal("recap_viewed"),
  v.literal("paywall_seen"),
);

export type ClientEventName = typeof clientEventNameValidator.type;

export const eventPropsValidator = v.record(
  v.string(),
  v.union(v.string(), v.number(), v.boolean()),
);

export type EventProps = typeof eventPropsValidator.type;

export const attributionValidator = v.object({
  anonId: v.string(),
  source: v.optional(v.string()),
});

export type Attribution = typeof attributionValidator.type;

const ANON_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const MAX_SOURCE_LENGTH = 64;
const MAX_PROP_COUNT = 10;
const MAX_PROP_KEY_LENGTH = 40;
const MAX_PROP_STRING_LENGTH = 200;

export function isValidAnonId(anonId: string): boolean {
  return ANON_ID_PATTERN.test(anonId);
}

export function clampEventProps(props: EventProps): EventProps {
  return Object.fromEntries(
    Object.entries(props)
      .filter(([key]) => key.length <= MAX_PROP_KEY_LENGTH)
      .slice(0, MAX_PROP_COUNT)
      .map(([key, value]) => [
        key,
        typeof value === "string"
          ? value.slice(0, MAX_PROP_STRING_LENGTH)
          : value,
      ]),
  );
}

export function isInternalEmail(
  email: string | undefined,
  rawAllowlist: string | undefined,
): boolean {
  if (!email || !rawAllowlist) {
    return false;
  }
  const normalizedEmail = email.trim().toLowerCase();
  return rawAllowlist
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0)
    .some((entry) =>
      entry.startsWith("@")
        ? normalizedEmail.endsWith(entry)
        : normalizedEmail === entry,
    );
}

export async function isInternalUser(
  ctx: QueryCtx,
  userId: Id<"users"> | undefined,
): Promise<boolean> {
  if (process.env[E2E_ENDPOINTS_ENV_VAR] === "true") return true;
  const user = userId ? await ctx.db.get(userId) : null;
  return isInternalEmail(user?.email, process.env.INTERNAL_ANALYTICS_EMAILS);
}

export async function recordEvent(
  ctx: MutationCtx,
  event: {
    name: ServerEventName | ClientEventName;
    userId?: Id<"users">;
    roomId?: Id<"rooms">;
    gameId?: string;
    attribution?: Attribution;
    isInternal?: boolean;
    props?: EventProps;
  },
): Promise<void> {
  const room = event.roomId ? await ctx.db.get(event.roomId) : null;
  const anonId =
    event.attribution && isValidAnonId(event.attribution.anonId)
      ? event.attribution.anonId
      : event.userId
        ? `user:${event.userId}`
        : "server";
  const isInternal =
    event.isInternal === true ||
    (await isInternalUser(ctx, event.userId)) ||
    (room !== null &&
      room.hostId !== event.userId &&
      (await isInternalUser(ctx, room.hostId)));

  await ctx.db.insert("events", {
    name: event.name,
    anonId,
    userId: event.userId,
    roomId: room?._id,
    gameId: event.gameId ?? room?.currentGameId,
    source: event.attribution?.source?.slice(0, MAX_SOURCE_LENGTH),
    isInternal,
    props: event.props,
    createdAt: Date.now(),
  });
}
