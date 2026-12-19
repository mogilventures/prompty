/**
 * Pure Polar.sh billing configuration, checkout payload construction,
 * response parsing, and fetch-injected checkout execution.
 *
 * No Node-only built-ins so Convex V8 queries (`getMyEntitlement`), Node actions
 * (`createCheckoutSession`), HTTP handlers, and Vitest tests share one source of truth.
 */

import type { PolarProductIdMap, PolarProductKind } from "./polarWebhook";

export const POLAR_PRODUCTION_CHECKOUTS_URL =
  "https://api.polar.sh/v1/checkouts/";
export const POLAR_SANDBOX_CHECKOUTS_URL =
  "https://sandbox-api.polar.sh/v1/checkouts/";

export type PolarServerMode = "production" | "sandbox";

export interface PolarEnv {
  POLAR_ACCESS_TOKEN?: string;
  POLAR_WEBHOOK_SECRET?: string;
  POLAR_SERVER?: string;
  POLAR_PRODUCT_HOST_PASS_ID?: string;
  POLAR_PRODUCT_CREDITS_100_ID?: string;
  POLAR_PRODUCT_CREDITS_500_ID?: string;
  SITE_URL?: string;
}

export function readPolarEnv(
  source: Readonly<Record<string, string | undefined>>,
): PolarEnv {
  return {
    POLAR_ACCESS_TOKEN: source.POLAR_ACCESS_TOKEN,
    POLAR_WEBHOOK_SECRET: source.POLAR_WEBHOOK_SECRET,
    POLAR_SERVER: source.POLAR_SERVER,
    POLAR_PRODUCT_HOST_PASS_ID: source.POLAR_PRODUCT_HOST_PASS_ID,
    POLAR_PRODUCT_CREDITS_100_ID: source.POLAR_PRODUCT_CREDITS_100_ID,
    POLAR_PRODUCT_CREDITS_500_ID: source.POLAR_PRODUCT_CREDITS_500_ID,
    SITE_URL: source.SITE_URL,
  };
}

export interface PolarCheckoutConfig {
  readonly accessToken: string;
  readonly server: PolarServerMode;
  readonly checkoutsEndpoint: string;
  readonly productIds: PolarProductIdMap;
  readonly siteUrl?: string;
}

export interface PolarCheckoutRequestBody {
  readonly products: readonly [string];
  readonly customer_email?: string;
  readonly success_url?: string;
  readonly metadata: {
    readonly userId: string;
    readonly productKind: PolarProductKind;
  };
}

export type PolarCheckoutResult =
  | {
      readonly ok: true;
      readonly checkoutUrl: string;
      readonly checkoutId: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export interface CreatePolarCheckoutParams {
  readonly userId: string;
  readonly customerEmail?: string | null;
  readonly productKind: PolarProductKind;
  readonly successUrl?: string;
  readonly env: PolarEnv;
  readonly fetchFn?: typeof fetch;
}

function readTrimmedEnv(value: string | undefined): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function resolvePolarServer(
  rawServer: string | undefined,
): PolarServerMode {
  return rawServer?.trim().toLowerCase() === "sandbox"
    ? "sandbox"
    : "production";
}

export function resolvePolarCheckoutsEndpoint(server: PolarServerMode): string {
  return server === "sandbox"
    ? POLAR_SANDBOX_CHECKOUTS_URL
    : POLAR_PRODUCTION_CHECKOUTS_URL;
}

export function resolvePolarProductIdMap(env: PolarEnv): PolarProductIdMap {
  return {
    hostPassProductId: readTrimmedEnv(env.POLAR_PRODUCT_HOST_PASS_ID),
    credits100ProductId: readTrimmedEnv(env.POLAR_PRODUCT_CREDITS_100_ID),
    credits500ProductId: readTrimmedEnv(env.POLAR_PRODUCT_CREDITS_500_ID),
  };
}

export function resolveProductIdForKind(
  productIds: PolarProductIdMap,
  productKind: PolarProductKind,
): string | undefined {
  switch (productKind) {
    case "host_pass":
      return productIds.hostPassProductId;
    case "credits_100":
      return productIds.credits100ProductId;
    case "credits_500":
      return productIds.credits500ProductId;
  }
}

/**
 * Returns true when Polar checkout and webhook fulfillment have the minimum
 * environment variables needed to operate safely.
 */
export function isPolarBillingConfigured(env: PolarEnv): boolean {
  const accessToken = readTrimmedEnv(env.POLAR_ACCESS_TOKEN);
  const webhookSecret = readTrimmedEnv(env.POLAR_WEBHOOK_SECRET);
  if (!accessToken || !webhookSecret) {
    return false;
  }

  const products = resolvePolarProductIdMap(env);
  return Boolean(
    products.hostPassProductId ||
      products.credits100ProductId ||
      products.credits500ProductId,
  );
}

export function parsePolarCheckoutConfig(
  env: PolarEnv,
): PolarCheckoutConfig | null {
  const accessToken = readTrimmedEnv(env.POLAR_ACCESS_TOKEN);
  if (!accessToken) {
    return null;
  }

  const server = resolvePolarServer(env.POLAR_SERVER);
  return {
    accessToken,
    server,
    checkoutsEndpoint: resolvePolarCheckoutsEndpoint(server),
    productIds: resolvePolarProductIdMap(env),
    siteUrl: readTrimmedEnv(env.SITE_URL),
  };
}

export function validateHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildPolarCheckoutRequestBody(params: {
  readonly productId: string;
  readonly userId: string;
  readonly productKind: PolarProductKind;
  readonly customerEmail?: string | null;
  readonly successUrl?: string;
}): PolarCheckoutRequestBody {
  const body: {
    products: [string];
    customer_email?: string;
    success_url?: string;
    metadata: {
      userId: string;
      productKind: PolarProductKind;
    };
  } = {
    products: [params.productId],
    metadata: {
      userId: params.userId,
      productKind: params.productKind,
    },
  };

  const trimmedEmail = params.customerEmail?.trim();
  if (trimmedEmail) {
    body.customer_email = trimmedEmail;
  }

  if (params.successUrl) {
    body.success_url = params.successUrl;
  }

  return body;
}

/**
 * Runtime-parse a Polar `/v1/checkouts/` JSON response without unsafe casts.
 */
export function parsePolarCheckoutResponse(
  payload: unknown,
): PolarCheckoutResult {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      error: "Polar returned an unexpected checkout response.",
    };
  }

  const rawId = payload.id;
  const rawUrl = payload.url;
  if (typeof rawId !== "string" || rawId.trim().length === 0) {
    return {
      ok: false,
      error: "Polar checkout response is missing checkout id.",
    };
  }

  if (typeof rawUrl !== "string") {
    return {
      ok: false,
      error: "Polar checkout response is missing checkout URL.",
    };
  }

  const validatedUrl = validateHttpUrl(rawUrl);
  if (!validatedUrl) {
    return {
      ok: false,
      error: "Polar returned an invalid checkout URL.",
    };
  }

  return {
    ok: true,
    checkoutId: rawId.trim(),
    checkoutUrl: validatedUrl,
  };
}

/**
 * Create a Polar checkout session via the injected `fetch` seam.
 * Never throws for expected billing/config/network failures or logs secrets.
 */
export async function createPolarCheckoutWithFetch(
  params: CreatePolarCheckoutParams,
): Promise<PolarCheckoutResult> {
  const config = parsePolarCheckoutConfig(params.env);
  if (!config) {
    return {
      ok: false,
      error: "Billing is not configured yet. Please check back at launch.",
    };
  }

  const productId = resolveProductIdForKind(
    config.productIds,
    params.productKind,
  );
  if (!productId) {
    return {
      ok: false,
      error: "This billing option is not configured yet.",
    };
  }

  let resolvedSuccessUrl: string | undefined;
  if (params.successUrl !== undefined) {
    const validated = validateHttpUrl(params.successUrl);
    if (!validated) {
      return {
        ok: false,
        error: "Invalid checkout return URL.",
      };
    }
    if (config.siteUrl) {
      const allowedOrigin = new URL(config.siteUrl).origin;
      if (new URL(validated).origin !== allowedOrigin) {
        return {
          ok: false,
          error: "Checkout return URL must match the application origin.",
        };
      }
    }
    resolvedSuccessUrl = validated;
  } else if (config.siteUrl) {
    const defaultUrl = validateHttpUrl(
      `${config.siteUrl.replace(/\/+$/, "")}/app/dashboard?checkout=success`,
    );
    if (defaultUrl) {
      resolvedSuccessUrl = defaultUrl;
    }
  }

  const requestBody = buildPolarCheckoutRequestBody({
    productId,
    userId: params.userId,
    productKind: params.productKind,
    customerEmail: params.customerEmail,
    successUrl: resolvedSuccessUrl,
  });

  const fetchFn = params.fetchFn ?? fetch;

  let response: Response;
  try {
    response = await fetchFn(config.checkoutsEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestBody),
    });
  } catch {
    return {
      ok: false,
      error: "Unable to reach billing provider. Please try again.",
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `Unable to start checkout (provider returned ${response.status}).`,
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      ok: false,
      error: "Polar returned an unreadable checkout response.",
    };
  }

  return parsePolarCheckoutResponse(payload);
}
