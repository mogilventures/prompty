"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { attributionValidator } from "./lib/events";
import { createLogger } from "./lib/logger";
import {
  createPolarCheckoutWithFetch,
  readPolarEnv,
  type PolarCheckoutResult,
} from "./lib/polarCheckout";

const log = createLogger("billing:checkout");

const GUEST_CHECKOUT_ERROR =
  "Sign in with email to purchase a Host Pass or credits.";

export const createCheckoutSession = action({
  args: {
    productKind: v.union(
      v.literal("host_pass"),
      v.literal("credits_100"),
      v.literal("credits_500"),
    ),
    successUrl: v.optional(v.string()),
    surface: v.optional(v.string()),
    attribution: v.optional(attributionValidator),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      checkoutUrl: v.string(),
      checkoutId: v.string(),
    }),
    v.object({
      ok: v.literal(false),
      error: v.string(),
    }),
  ),
  handler: async (ctx, args): Promise<PolarCheckoutResult> => {
    const checkoutUser = await ctx.runQuery(
      internal.billingMutations.getCheckoutUser,
      {},
    );

    if (!checkoutUser.authenticated || checkoutUser.isAnonymous) {
      return {
        ok: false,
        error: GUEST_CHECKOUT_ERROR,
      };
    }

    const result = await createPolarCheckoutWithFetch({
      userId: checkoutUser.userId,
      customerEmail: checkoutUser.email,
      productKind: args.productKind,
      successUrl: args.successUrl,
      env: readPolarEnv(process.env),
    });

    if (!result.ok) {
      log.warn("checkout_session_failed", {
        productKind: args.productKind,
        reason: result.error,
      });
    } else {
      log.info("checkout_session_created", {
        productKind: args.productKind,
        checkoutId: result.checkoutId,
      });
      await ctx.runMutation(internal.analytics.recordCheckoutStarted, {
        userId: checkoutUser.userId,
        attribution: args.attribution,
        props: {
          productKind: args.productKind,
          checkoutId: result.checkoutId,
          ...(args.surface ? { surface: args.surface.slice(0, 40) } : {}),
        },
      });
    }

    return result;
  },
});
