import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { auth } from "./auth";
import { internal } from "./_generated/api";

const http = httpRouter();

auth.addHttpRoutes(http);

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => {
    return new Response("OK", { status: 200 });
  }),
});

function isE2ERequest(req: Request): boolean {
  const origin = req.headers.get("origin") || "";
  const host = req.headers.get("host") || "";
  const e2eToken = req.headers.get("x-e2e-test") || "";

  if (e2eToken === "true") {
    return true;
  }

  return (
    origin.includes("localhost") ||
    origin.includes("127.0.0.1") ||
    host.includes("localhost") ||
    host.includes("127.0.0.1")
  );
}

http.route({
  path: "/e2e/mock-images",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequest(req)) {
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

      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: roomCode.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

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

http.route({
  path: "/e2e/room-state",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequest(req)) {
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

      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: code.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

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

http.route({
  path: "/e2e/force-transition",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!isE2ERequest(req)) {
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

      const roomId = await ctx.runQuery(internal.__tests__.e2e.getRoomByCode, {
        code: roomCode.toUpperCase(),
      });

      if (!roomId) {
        return new Response(
          JSON.stringify({ error: "Room not found" }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

      const state = await ctx.runQuery(internal.__tests__.fixtures.getTestRoomState, {
        roomId,
      });

      if (!state.currentRound) {
        return new Response(
          JSON.stringify({ error: "No active round" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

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

export default http;