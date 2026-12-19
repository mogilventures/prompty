/**
 * Fail-closed guard for E2E-only HTTP routes registered in `convex/http.ts`.
 *
 * Callers can rely on `isE2ERequestAllowed` denying every request unless the
 * deployment explicitly opts in via `ENABLE_E2E_ENDPOINTS="true"` and the
 * request also carries the `x-e2e-test: true` header or a localhost
 * `origin`/`host`.
 */

/**
 * Name of the Convex environment variable that turns on E2E HTTP routes
 * (`/e2e/mock-images`, `/e2e/room-state`, `/e2e/force-transition`).
 * Set it to exactly "true" on a dev or test deployment
 * (`npx convex env set ENABLE_E2E_ENDPOINTS true`). Never set it on production.
 */
export const E2E_ENDPOINTS_ENV_VAR = "ENABLE_E2E_ENDPOINTS";

type Env = Record<string, string | undefined>;

const LOCALHOST_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLocalhostOrigin(origin: string): boolean {
  if (!origin) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.username === "" &&
      parsed.password === "" &&
      LOCALHOST_HOSTNAMES.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function isLocalhostHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || /[\s/@\\?#]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(`http://${trimmed}`);
    return (
      parsed.username === "" &&
      parsed.password === "" &&
      parsed.pathname === "/" &&
      parsed.search === "" &&
      parsed.hash === "" &&
      LOCALHOST_HOSTNAMES.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

/**
 * True only when the deployment explicitly opts in to E2E HTTP routes.
 * Fails closed: unset, empty, or any value other than exact "true" keeps
 * all `/e2e/*` routes disabled (404) so production deployments are never
 * exposed via spoofable request headers.
 */
export function areE2EEndpointsEnabled(env: Env): boolean {
  return env[E2E_ENDPOINTS_ENV_VAR] === "true";
}

/**
 * Gate for `/e2e/*` HTTP handlers.
 *
 * Client-supplied headers (`x-e2e-test`, `origin`, `host`) are spoofable and
 * never unlock E2E routes on their own. The deployment must first opt in via
 * `ENABLE_E2E_ENDPOINTS="true"`, and the request must carry either
 * `x-e2e-test: true` or a localhost `origin`/`host`.
 */
export function isE2ERequestAllowed(
  req: Pick<Request, "headers">,
  env: Env,
): boolean {
  if (!areE2EEndpointsEnabled(env)) {
    return false;
  }

  const e2eToken = req.headers.get("x-e2e-test") ?? "";
  if (e2eToken === "true") {
    return true;
  }

  const origin = req.headers.get("origin") ?? "";
  const host = req.headers.get("host") ?? "";

  return isLocalhostOrigin(origin) || isLocalhostHost(host);
}
