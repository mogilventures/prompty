import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import {
  attributionValidator,
  clampEventProps,
  clientEventNameValidator,
  eventPropsValidator,
  isValidAnonId,
  recordEvent,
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
