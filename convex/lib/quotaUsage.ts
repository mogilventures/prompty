import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { CreditSource } from "./quota";

const RESERVATION_MAX_AGE_MS = 60 * 60 * 1000;

function countConsumedImages(entries: Doc<"generationLedger">[]): number {
  return entries.filter(
    (entry) =>
      !entry.cacheHit &&
      (entry.status === "succeeded" || entry.status === "reserved"),
  ).length;
}

export async function countHostImagesToday(
  ctx: QueryCtx,
  hostUserId: Id<"users">,
  dayKey: string,
): Promise<number> {
  const entries = await ctx.db
    .query("generationLedger")
    .withIndex("by_host_and_day", (q) =>
      q.eq("hostUserId", hostUserId).eq("dayKey", dayKey),
    )
    .collect();
  return countConsumedImages(entries);
}

async function listDayEntries(
  ctx: QueryCtx,
  dayKey: string,
  isPaid: boolean,
): Promise<Doc<"generationLedger">[]> {
  return await ctx.db
    .query("generationLedger")
    .withIndex("by_day_and_isPaid", (q) =>
      q.eq("dayKey", dayKey).eq("isPaid", isPaid ? true : undefined),
    )
    .collect();
}

export async function countGlobalImagesToday(
  ctx: QueryCtx,
  dayKey: string,
  isPaid: boolean,
): Promise<number> {
  const entries = await listDayEntries(ctx, dayKey, isPaid);
  return countConsumedImages(
    entries.filter(
      (entry) => entry.isGuestSolo !== true && entry.isGuestHost !== true,
    ),
  );
}

export async function countGuestSoloImagesToday(
  ctx: QueryCtx,
  dayKey: string,
): Promise<number> {
  const entries = await listDayEntries(ctx, dayKey, false);
  return countConsumedImages(
    entries.filter((entry) => entry.isGuestSolo === true),
  );
}

export async function countGuestHostImagesToday(
  ctx: QueryCtx,
  dayKey: string,
): Promise<number> {
  const entries = await listDayEntries(ctx, dayKey, false);
  return countConsumedImages(
    entries.filter((entry) => entry.isGuestHost === true),
  );
}

export async function isGuestSoloHost(
  ctx: QueryCtx,
  room: Doc<"rooms"> | null,
  hostUserId: Id<"users">,
): Promise<boolean> {
  if (room?.isSolo !== true) {
    return false;
  }
  const hostUser = await ctx.db.get(hostUserId);
  return hostUser?.isAnonymous === true;
}

export async function isGuestMultiplayerHost(
  ctx: QueryCtx,
  room: Doc<"rooms"> | null,
  hostUserId: Id<"users">,
): Promise<boolean> {
  if (!room || room.isSolo === true) {
    return false;
  }
  const hostUser = await ctx.db.get(hostUserId);
  return hostUser?.isAnonymous === true;
}

export async function getHostEntitlement(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"hostEntitlements"> | null> {
  return await ctx.db
    .query("hostEntitlements")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

export async function listReservedCredits(
  ctx: QueryCtx,
  hostUserId: Id<"users">,
  source: CreditSource,
): Promise<Doc<"generationLedger">[]> {
  const entries = await ctx.db
    .query("generationLedger")
    .withIndex("by_host_and_status", (q) =>
      q
        .eq("hostUserId", hostUserId)
        .eq("status", "reserved")
        .gt("_creationTime", Date.now() - RESERVATION_MAX_AGE_MS),
    )
    .collect();
  return entries.filter((entry) => entry.creditSource === source);
}
