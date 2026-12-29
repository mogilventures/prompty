import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildInviteUrl } from "../inviteUrl";
import { hasCreateRoomIntent, resolvePostLogin } from "../postLogin";
import { generateQrCode } from "../qrCode";

describe("first-touch attribution", () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the first source and the same anon id across page loads", async () => {
    const firstLoad = await import("../analytics");
    firstLoad.captureFirstTouch("?utm_source=tiktok&from=qr");
    const first = firstLoad.getAttribution();

    vi.resetModules();
    const secondLoad = await import("../analytics");
    secondLoad.captureFirstTouch("?from=recap");

    expect(first.source).toBe("tiktok");
    expect(first.anonId).toMatch(/^[0-9a-f]{32}$/);
    expect(secondLoad.getAttribution()).toEqual(first);
  });

  it("falls back to from, then direct", async () => {
    const analytics = await import("../analytics");
    analytics.captureFirstTouch("?from=recap");
    expect(analytics.getAttribution().source).toBe("recap");

    stored.clear();
    vi.resetModules();
    const direct = await import("../analytics");
    direct.captureFirstTouch("");
    expect(direct.getAttribution().source).toBe("direct");
  });

  it("still returns a stable anon id when storage is blocked", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const analytics = await import("../analytics");
    expect(analytics.getAnonId()).toBe(analytics.getAnonId());
  });
});

describe("resolvePostLogin", () => {
  it("carries a create-room intent to the dashboard", () => {
    expect(
      resolvePostLogin({ guestHostPrompt: true, pendingAction: "create_room" }),
    ).toEqual({
      to: "/app/dashboard",
      state: { pendingAction: "create_room" },
    });
  });

  it("returns to the page that asked for login, else the dashboard", () => {
    expect(
      resolvePostLogin({
        from: { pathname: "/room/abc", search: "?checkout=success" },
      }),
    ).toEqual({ to: "/room/abc?checkout=success" });
    expect(resolvePostLogin(null)).toEqual({ to: "/app/dashboard" });
    expect(hasCreateRoomIntent({ pendingAction: "other" })).toBe(false);
  });
});

describe("buildInviteUrl", () => {
  it("points at the join page and still fits in a QR code", () => {
    const url = buildInviteUrl("https://app.prompty.games", "ABC123", "qr");
    expect(url).toBe("https://app.prompty.games/join/ABC123?from=qr");
    expect(generateQrCode(url, "M").matrix.length).toBeGreaterThan(0);
  });
});
