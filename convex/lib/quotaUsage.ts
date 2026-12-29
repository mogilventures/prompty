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

export async function countGlobalImagesToday(
  ctx: QueryCtx,
  dayKey: string,
  isPaid: boolean,
): Promise<number> {
  const entries = await ctx.db
    .query("generationLedger")
    .withIndex("by_day_and_isPaid", (q) =>
      q.eq("dayKey", dayKey).eq("isPaid", isPaid ? true : undefined),
    )
    .collect();
  return countConsumedImages(entries);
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
