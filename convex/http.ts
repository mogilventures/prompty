import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { auth } from "./auth";
import { api, internal } from "./_generated/api";
import {
  DEFAULT_CONVEX_SITE_URL,
  renderNotFoundOgHtml,
  renderRecapOgHtml,
} from "./lib/ogRecapMarkup";
import { isE2ERequestAllowed } from "./lib/e2eHttpGuard";
import { createLogger } from "./lib/logger";
import { readPolarEnv, resolvePolarProductIdMap } from "./lib/polarCheckout";
import {
  parsePolarWebhookEvent,
  verifyPolarWebhookSignature,
} from "./lib/polarWebhook";

const http = httpRouter();
const polarWebhookLog = createLogger("billing:webhook");

// Add authentication routes
auth.addHttpRoutes(http);

// Health check endpoint
http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => {
    return new Response("OK", { status: 200 });
  }),
});

// =============================================================================
// E2E Testing Endpoints (opt-in only via ENABLE_E2E_ENDPOINTS="true")
// =============================================================================
// Production does not set ENABLE_E2E_ENDPOINTS, so all /e2e/* routes fail
// closed with 404 regardless of client-supplied headers (see convex/lib/e2eHttpGuard.ts).

/**
 * POST /e2e/mock-images
 * Mock image generation for E2E tests. Bypasses real AI.
 */
http.route({
  path: "/e2e/mock-images",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequestAllowed(req, process.env)) {
      return new Response("Not Found", { status: 404 });
    }

    try {
      const body = await req.json();
      const roomCode = body.roomCode as string;

      if (!roomCode) {
        return new Response(
          JSON.stringify({ error: "Missing roomCode" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      // Get room ID by code
      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: roomCode.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

      // Mock the images
      const result = await ctx.runMutation(
        internal.__tests__.e2e.mockImageGenerationForE2E,
        { roomId }
      );

      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({ error: String(error) }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  }),
});

/**
 * GET /e2e/room-state?code=XXXX
 * Get current room state for E2E test assertions.
 */
http.route({
  path: "/e2e/room-state",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequestAllowed(req, process.env)) {
      return new Response("Not Found", { status: 404 });
    }

    try {
      const url = new URL(req.url);
      const code = url.searchParams.get("code");

      if (!code) {
        return new Response(
          JSON.stringify({ error: "Missing code parameter" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      // Get room ID by code
      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: code.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

      // Get room state
      const state = await ctx.runQuery(internal.__tests__.fixtures.getTestRoomState, {
        roomId,
      });

      return new Response(JSON.stringify(state), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({ error: String(error) }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  }),
});

/**
 * POST /e2e/force-transition
 * Force phase transition for current round (skip timers).
 */
http.route({
  path: "/e2e/force-transition",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequestAllowed(req, process.env)) {
      return new Response("Not Found", { status: 404 });
    }

    try {
      const body = await req.json();
      const roomCode = body.roomCode as string;

      if (!roomCode) {
        return new Response(
          JSON.stringify({ error: "Missing roomCode" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      // Get room ID by code
      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: roomCode.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

      // Get current round
      const state = await ctx.runQuery(internal.__tests__.fixtures.getTestRoomState, {
        roomId,
      });

      if (!state.currentRound) {
        return new Response(
          JSON.stringify({ error: "No active round" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      // Force transition
      await ctx.runMutation(internal.__tests__.fixtures.forcePhaseTransition, {
        roundId: state.currentRound._id,
      });

      return new Response(
        JSON.stringify({ success: true }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    } catch (error) {
      return new Response(
        JSON.stringify({ error: String(error) }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  }),
});

http.route({
  path: "/webhooks/polar",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const webhookSecret = process.env.POLAR_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      polarWebhookLog.warn("polar_webhook_unconfigured");
      return new Response(
        JSON.stringify({ error: "Polar webhook secret is not configured." }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }

    const rawBody = await req.text();
    const verification = await verifyPolarWebhookSignature({
      rawBody,
      headers: req.headers,
      secret: webhookSecret,
    });

    if (!verification.ok) {
      polarWebhookLog.warn("polar_webhook_signature_rejected", {
        reason: verification.reason,
      });
      const status = verification.reason === "invalid_secret" ? 500 : 401;
      return new Response(
        JSON.stringify({ error: verification.message }),
        { status, headers: { "Content-Type": "application/json" } },
      );
    }

    const parsed = parsePolarWebhookEvent(
      rawBody,
      resolvePolarProductIdMap(readPolarEnv(process.env)),
    );
    if (!parsed.ok) {
      polarWebhookLog.warn("polar_webhook_payload_invalid", {
        webhookId: verification.webhookId,
        reason: parsed.reason,
      });
      return new Response(
        JSON.stringify({ error: parsed.message }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const result = await ctx.runMutation(
      internal.billingMutations.applyPolarWebhookEvent,
      {
        webhookId: verification.webhookId,
        webhookTimestampMs: verification.webhookTimestamp * 1000,
        event: parsed.event,
      },
    );

    return new Response(
      JSON.stringify({
        received: true,
        duplicate: result.duplicate,
        status: result.status,
      }),
      {
        status: result.status === "unfulfilled" ? 202 : 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  }),
});

http.route({
  path: "/og/recap-image",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const recapId = url.searchParams.get("id")?.trim() ?? "";

    if (!recapId || recapId.length > 128) {
      return new Response("Recap Not Found", {
        status: 404,
        headers: { "Cache-Control": "public, max-age=60" },
      });
    }

    const rendered = await ctx.runAction(
      internal.generate.ogRecap.renderRecapOgImage,
      { recapId },
    );

    if (!rendered) {
      return new Response("Recap Not Found", {
        status: 404,
        headers: { "Cache-Control": "public, max-age=60" },
      });
    }

    return new Response(rendered.bytes, {
      status: 200,
      headers: {
        "Content-Type": rendered.contentType,
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }),
});

http.route({
  path: "/og/recap",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const recapId = url.searchParams.get("id")?.trim() ?? "";
    const convexSiteUrl =
      process.env.CONVEX_SITE_URL?.trim() ||
      (url.origin && url.origin !== "null"
        ? url.origin
        : DEFAULT_CONVEX_SITE_URL);

    if (!recapId || recapId.length > 128) {
      return new Response(renderNotFoundOgHtml(""), {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=60",
        },
      });
    }

    const recap = await ctx.runQuery(api.game.getPublicGameRecap, { recapId });
    if (!recap) {
      return new Response(renderNotFoundOgHtml(recapId), {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=60",
        },
      });
    }

    return new Response(renderRecapOgHtml(recap, recapId, convexSiteUrl), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    });
  }),
});

export default http;