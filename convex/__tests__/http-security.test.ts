import { convexTest } from "convex-test";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import {
  E2E_ENDPOINTS_ENV_VAR,
  areE2EEndpointsEnabled,
  isE2ERequestAllowed,
} from "../lib/e2eHttpGuard";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request("https://example.convex.site/e2e/room-state", {
    headers,
  });
}

describe("e2eHttpGuard", () => {
  it("uses the env var name documented for deployments", () => {
    expect(E2E_ENDPOINTS_ENV_VAR).toBe("ENABLE_E2E_ENDPOINTS");
  });

  describe("areE2EEndpointsEnabled", () => {
    it("fails closed when the env var is unset", () => {
      expect(areE2EEndpointsEnabled({})).toBe(false);
    });

    it.each(["", "false", "0", "1", "TRUE", "yes", " true", "true "])(
      "fails closed for %j",
      (value) => {
        expect(
          areE2EEndpointsEnabled({ [E2E_ENDPOINTS_ENV_VAR]: value }),
        ).toBe(false);
      },
    );

    it('returns true only when the env var is strictly "true"', () => {
      expect(
        areE2EEndpointsEnabled({ [E2E_ENDPOINTS_ENV_VAR]: "true" }),
      ).toBe(true);
    });
  });

  describe("isE2ERequestAllowed", () => {
    const spoofedHeaders = {
      "x-e2e-test": "true",
      origin: "http://localhost:8080",
      host: "localhost:3210",
    };

    it("denies spoofed x-e2e-test and localhost headers when env var is unset", () => {
      expect(isE2ERequestAllowed(makeRequest(spoofedHeaders), {})).toBe(false);
    });

    it.each(["", "false", "1", "TRUE", "yes", " true"])(
      "denies spoofed headers when env var is %j",
      (value) => {
        const env = { [E2E_ENDPOINTS_ENV_VAR]: value };
        expect(isE2ERequestAllowed(makeRequest(spoofedHeaders), env)).toBe(
          false,
        );
      },
    );

    describe('when ENABLE_E2E_ENDPOINTS is "true"', () => {
      const enabledEnv = { [E2E_ENDPOINTS_ENV_VAR]: "true" };

      it('allows requests with x-e2e-test: "true"', () => {
        expect(
          isE2ERequestAllowed(
            makeRequest({ "x-e2e-test": "true" }),
            enabledEnv,
          ),
        ).toBe(true);
      });

      it.each([
        "http://localhost:8080",
        "https://localhost:3000",
        "http://localhost",
        "http://127.0.0.1:8080",
        "http://[::1]:8080",
      ])("allows requests with localhost origin %s", (origin) => {
        expect(isE2ERequestAllowed(makeRequest({ origin }), enabledEnv)).toBe(
          true,
        );
      });

      it.each([
        "localhost",
        "localhost:3210",
        "127.0.0.1",
        "127.0.0.1:3210",
        "[::1]:3210",
      ])("allows requests with localhost host %s", (host) => {
        expect(isE2ERequestAllowed(makeRequest({ host }), enabledEnv)).toBe(
          true,
        );
      });

      it("denies requests with no qualifying headers", () => {
        expect(isE2ERequestAllowed(makeRequest(), enabledEnv)).toBe(false);
      });

      it.each(["", "false", "1", "TRUE", "yes", "true1"])(
        "denies non-exact x-e2e-test header value %j",
        (value) => {
          expect(
            isE2ERequestAllowed(
              makeRequest({ "x-e2e-test": value }),
              enabledEnv,
            ),
          ).toBe(false);
        },
      );

      it.each([
        "https://prompty.app",
        "https://evil-localhost.com",
        "https://localhost.evil.com",
        "http://127.0.0.1.evil.com",
        "http://localhost@evil.com",
        "javascript:localhost",
        "not-a-valid-url",
      ])("denies non-localhost or spoofed origin %s", (origin) => {
        expect(isE2ERequestAllowed(makeRequest({ origin }), enabledEnv)).toBe(
          false,
        );
      });

      it.each([
        "prompty.convex.site",
        "evil-localhost.com:8080",
        "localhost.evil.com",
        "localhost@evil.com",
        "localhost:3210/path",
        "localhost?query=1",
        "localhost#hash",
      ])("denies non-localhost or spoofed host %s", (host) => {
        expect(isE2ERequestAllowed(makeRequest({ host }), enabledEnv)).toBe(
          false,
        );
      });
    });
  });
});

describe("convex/http.ts /e2e/* routes", () => {
  const originalEnvValue = process.env[E2E_ENDPOINTS_ENV_VAR];

  beforeEach(() => {
    delete process.env[E2E_ENDPOINTS_ENV_VAR];
  });

  afterEach(() => {
    if (originalEnvValue === undefined) {
      delete process.env[E2E_ENDPOINTS_ENV_VAR];
    } else {
      process.env[E2E_ENDPOINTS_ENV_VAR] = originalEnvValue;
    }
  });

  it("returns 404 for all /e2e/* routes when ENABLE_E2E_ENDPOINTS is unset, even with spoofed headers", async () => {
    const t = convexTest(schema);
    const { roomCode } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 2 },
    );

    const spoofedHeaders = {
      "Content-Type": "application/json",
      "x-e2e-test": "true",
      Origin: "http://localhost:8080",
      Host: "localhost:3210",
    };

    const mockImagesRes = await t.fetch("/e2e/mock-images", {
      method: "POST",
      headers: spoofedHeaders,
      body: JSON.stringify({ roomCode }),
    });
    expect(mockImagesRes.status).toBe(404);
    expect(await mockImagesRes.text()).toBe("Not Found");

    const roomStateRes = await t.fetch(`/e2e/room-state?code=${roomCode}`, {
      method: "GET",
      headers: spoofedHeaders,
    });
    expect(roomStateRes.status).toBe(404);
    expect(await roomStateRes.text()).toBe("Not Found");

    const forceTransitionRes = await t.fetch("/e2e/force-transition", {
      method: "POST",
      headers: spoofedHeaders,
      body: JSON.stringify({ roomCode }),
    });
    expect(forceTransitionRes.status).toBe(404);
    expect(await forceTransitionRes.text()).toBe("Not Found");
  });

  it('returns 404 for /e2e/* routes when ENABLE_E2E_ENDPOINTS is "false"', async () => {
    process.env[E2E_ENDPOINTS_ENV_VAR] = "false";
    const t = convexTest(schema);

    const res = await t.fetch("/e2e/room-state?code=ABCD12", {
      method: "GET",
      headers: { "x-e2e-test": "true", Origin: "http://localhost:8080" },
    });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not Found");
  });

  it('allows /e2e/* routes only when ENABLE_E2E_ENDPOINTS is "true" and headers qualify', async () => {
    process.env[E2E_ENDPOINTS_ENV_VAR] = "true";
    const t = convexTest(schema);
    const { roomCode } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount: 2 },
    );

    // Non-E2E, non-localhost request is still denied even when opted in.
    const deniedRes = await t.fetch(`/e2e/room-state?code=${roomCode}`, {
      method: "GET",
      headers: {
        Origin: "https://prompty.app",
        Host: "prompty.convex.site",
      },
    });
    expect(deniedRes.status).toBe(404);
    expect(await deniedRes.text()).toBe("Not Found");

    // Authorized E2E request reaches the handler.
    const stateRes = await t.fetch(`/e2e/room-state?code=${roomCode}`, {
      method: "GET",
      headers: {
        Origin: "http://localhost:8080",
        "x-e2e-test": "true",
      },
    });
    expect(stateRes.status).toBe(200);
    const state = await stateRes.json();
    expect(state.room.status).toBe("waiting");
    expect(state.players).toHaveLength(2);

    // Confirm /e2e/mock-images and /e2e/force-transition also pass the gate.
    const mockImagesRes = await t.fetch("/e2e/mock-images", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-e2e-test": "true",
      },
      body: JSON.stringify({}),
    });
    expect(mockImagesRes.status).toBe(400);

    const forceTransitionRes = await t.fetch("/e2e/force-transition", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-e2e-test": "true",
      },
      body: JSON.stringify({}),
    });
    expect(forceTransitionRes.status).toBe(400);
  });
});
