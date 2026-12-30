import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  attributionValidator,
  clampEventProps,
  clientEventNameValidator,
  eventPropsValidator,
  isInternalEmail,
  isInternalUser,
  isValidAnonId,
  recordEvent,
  type ClientEventName,
  type ServerEventName,
} from "./lib/events";

export const trackEvent = mutation({
  args: {
    name: clientEventNameValidator,
    attribution: attributionValidator,
    roomId: v.optional(v.id("rooms")),
    isInternal: v.optional(v.boolean()),
    props: v.optional(eventPropsValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!isValidAnonId(args.attribution.anonId)) {
      return null;
    }
    const userId = await getAuthUserId(ctx);
    await recordEvent(ctx, {
      name: args.name,
      userId: userId ?? undefined,
      roomId: args.roomId,
      attribution: args.attribution,
      isInternal: args.isInternal,
      props: args.props ? clampEventProps(args.props) : undefined,
    });
    return null;
  },
});

export const recordCheckoutStarted = internalMutation({
  args: {
    userId: v.id("users"),
    attribution: v.optional(attributionValidator),
    props: eventPropsValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await recordEvent(ctx, { name: "checkout_started", ...args });
    return null;
  },
});

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_FUNNEL_DAYS = 7;
const MAX_FUNNEL_DAYS = 30;
const MIN_GROUP_PLAYERS = 3;

const FUNNEL_EVENTS = {
  landingViewed: "landing_viewed",
  hostIntent: "host_intent",
  roomCreated: "room_created",
  gameStarted: "game_started",
  roundCompleted: "round_completed",
  gameCompleted: "game_completed",
  rematchStarted: "rematch_started",
  quotaBlocked: "quota_blocked",
  paywallSeen: "paywall_seen",
  checkoutStarted: "checkout_started",
  purchase: "purchase",
  inviteShared: "invite_shared",
  recapViewed: "recap_viewed",
} as const satisfies Record<string, ServerEventName | ClientEventName>;

function ratio(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

export const getDailyFunnel = internalQuery({
  args: { days: v.optional(v.number()) },
  returns: v.object({
    windowDays: v.number(),
    fromTimestamp: v.number(),
    toTimestamp: v.number(),
    funnelCounts: v.object({
      landingViewed: v.number(),
      hostIntent: v.number(),
      roomCreated: v.number(),
      gameStarted: v.number(),
      roundCompleted: v.number(),
      gameCompleted: v.number(),
      rematchStarted: v.number(),
      quotaBlocked: v.number(),
      paywallSeen: v.number(),
      checkoutStarted: v.number(),
      purchase: v.number(),
      inviteShared: v.number(),
      recapViewed: v.number(),
    }),
    weeklyActivatedGroups: v.number(),
    soloGamesCompleted: v.number(),
    rates: v.object({
      completionRate: v.number(),
      rematchRate: v.number(),
      landingToHostIntentRate: v.number(),
    }),
    imageEconomics: v.object({
      totalSucceeded: v.number(),
      totalFailed: v.number(),
      cacheHits: v.number(),
      failureRate: v.number(),
      totalEstimatedCostUsd: v.number(),
      avgCostPerGameUsd: v.number(),
    }),
    leadInquiriesCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const requestedDays =
      args.days !== undefined && Number.isFinite(args.days) ? args.days : DEFAULT_FUNNEL_DAYS;
    const windowDays = Math.min(MAX_FUNNEL_DAYS, Math.max(1, Math.floor(requestedDays)));
    const toTimestamp = Date.now();
    const fromTimestamp = toTimestamp - windowDays * DAY_MS;

    const listEvents = async (name: string) => {
      const events = await ctx.db
        .query("events")
        .withIndex("by_name_and_createdAt", (q) =>
          q.eq("name", name).gte("createdAt", fromTimestamp).lte("createdAt", toTimestamp),
        )
        .collect();
      return events.filter((event) => !event.isInternal);
    };
    const count = async (key: keyof typeof FUNNEL_EVENTS) =>
      (await listEvents(FUNNEL_EVENTS[key])).length;

    const completedGames = await listEvents(FUNNEL_EVENTS.gameCompleted);
    const funnelCounts = {
      landingViewed: await count("landingViewed"),
      hostIntent: await count("hostIntent"),
      roomCreated: await count("roomCreated"),
      gameStarted: await count("gameStarted"),
      roundCompleted: await count("roundCompleted"),
      gameCompleted: completedGames.length,
      rematchStarted: await count("rematchStarted"),
      quotaBlocked: await count("quotaBlocked"),
      paywallSeen: await count("paywallSeen"),
      checkoutStarted: await count("checkoutStarted"),
      purchase: await count("purchase"),
      inviteShared: await count("inviteShared"),
      recapViewed: await count("recapViewed"),
    };

    const activatedHosts = new Set<Id<"users">>();
    let soloGamesCompleted = 0;
    for (const game of completedGames) {
      const room = game.roomId ? await ctx.db.get(game.roomId) : null;
      if (room?.isSolo) {
        soloGamesCompleted++;
      } else if (game.userId && Number(game.props?.playerCount) >= MIN_GROUP_PLAYERS) {
        activatedHosts.add(game.userId);
      }
    }

    const ledger = await ctx.db
      .query("generationLedger")
      .withIndex("by_createdAt", (q) =>
        q.gte("createdAt", fromTimestamp).lte("createdAt", toTimestamp),
      )
      .collect();
    const internalHosts = new Map<Id<"users">, boolean>();
    let totalSucceeded = 0;
    let totalFailed = 0;
    let cacheHits = 0;
    let totalEstimatedCostUsd = 0;
    for (const entry of ledger) {
      const isInternal =
        internalHosts.get(entry.hostUserId) ?? (await isInternalUser(ctx, entry.hostUserId));
      internalHosts.set(entry.hostUserId, isInternal);
      if (isInternal) continue;
      if (entry.status === "succeeded") totalSucceeded++;
      if (entry.status === "failed") totalFailed++;
      if (entry.cacheHit) cacheHits++;
      totalEstimatedCostUsd += entry.estimatedCostUsd;
    }

    const inquiries = await ctx.db
      .query("eventInquiries")
      .withIndex("by_created_at", (q) =>
        q.gte("createdAt", fromTimestamp).lte("createdAt", toTimestamp),
      )
      .collect();

    return {
      windowDays,
      fromTimestamp,
      toTimestamp,
      funnelCounts,
      weeklyActivatedGroups: activatedHosts.size,
      soloGamesCompleted,
      rates: {
        completionRate: ratio(funnelCounts.gameCompleted, funnelCounts.gameStarted),
        rematchRate: ratio(funnelCounts.rematchStarted, funnelCounts.gameCompleted),
        landingToHostIntentRate: ratio(funnelCounts.hostIntent, funnelCounts.landingViewed),
      },
      imageEconomics: {
        totalSucceeded,
        totalFailed,
        cacheHits,
        failureRate: ratio(totalFailed, totalSucceeded + totalFailed),
        totalEstimatedCostUsd,
        avgCostPerGameUsd: ratio(totalEstimatedCostUsd, funnelCounts.gameStarted),
      },
      leadInquiriesCount: inquiries.filter(
        (inquiry) => !isInternalEmail(inquiry.email, process.env.INTERNAL_ANALYTICS_EMAILS),
      ).length,
    };
  },
});
