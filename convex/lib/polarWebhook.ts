/**
 * Pure Standard Webhooks HMAC-SHA256 verifier and Polar.sh event parser.
 *
 * Uses Web Crypto (`crypto.subtle`) with zero Node-only built-ins so it runs
 * identically in Convex V8 (`httpAction`), Node actions, and Vitest edge-runtime.
 */

export const POLAR_WEBHOOK_TOLERANCE_SECONDS = 300;
export const HOST_PASS_PERIOD_IMAGE_CREDITS = 700;
export const HOST_PASS_ONE_TIME_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
export const PARTY_PACK_IMAGE_CREDITS = 300;
export const LARGE_PACK_IMAGE_CREDITS = 500;

export type PolarProductKind = "host_pass" | "credits_100" | "credits_500";

export interface PolarProductIdMap {
  hostPassProductId?: string;
  credits100ProductId?: string;
  credits500ProductId?: string;
}

export type WebhookHeaderSource =
  | Headers
  | Readonly<Record<string, string | undefined>>;

export type PolarWebhookVerifyFailureReason =
  | "missing_headers"
  | "invalid_timestamp"
  | "timestamp_out_of_range"
  | "invalid_secret"
  | "invalid_signature";

export type PolarWebhookVerifyResult =
  | {
      readonly ok: true;
      readonly webhookId: string;
      readonly webhookTimestamp: number;
    }
  | {
      readonly ok: false;
      readonly reason: PolarWebhookVerifyFailureReason;
      readonly message: string;
    };

export interface VerifyPolarWebhookInput {
  readonly rawBody: string;
  readonly headers: WebhookHeaderSource;
  readonly secret: string;
  readonly nowMs?: number;
  readonly toleranceSeconds?: number;
}

export type ParsedPolarWebhookEvent =
  | {
      readonly kind: "order.paid";
      readonly eventType: "order.paid";
      readonly orderId: string;
      readonly userId?: string;
      readonly productKind?: PolarProductKind;
      readonly productId?: string;
      readonly polarCustomerId?: string;
      readonly polarSubscriptionId?: string;
      readonly periodEnd?: number;
      readonly customerEmail?: string;
      readonly amountCents?: number;
    }
  | {
      readonly kind: "order.refunded";
      readonly eventType: "order.refunded";
      readonly orderId: string;
      readonly userId?: string;
      readonly productKind?: PolarProductKind;
      readonly productId?: string;
      readonly polarCustomerId?: string;
      readonly polarSubscriptionId?: string;
      readonly periodEnd?: number;
      readonly customerEmail?: string;
      readonly refundedFraction?: number;
    }
  | {
      readonly kind: "subscription.active";
      readonly eventType: "subscription.active";
      readonly polarSubscriptionId: string;
      readonly status: string;
      readonly userId?: string;
      readonly productKind?: PolarProductKind;
      readonly productId?: string;
      readonly polarCustomerId?: string;
      readonly customerEmail?: string;
      readonly expiresAt?: number;
      readonly eventTimestampMs?: number;
    }
  | {
      readonly kind: "subscription.updated";
      readonly eventType: "subscription.updated";
      readonly polarSubscriptionId: string;
      readonly status: string;
      readonly userId?: string;
      readonly productKind?: PolarProductKind;
      readonly productId?: string;
      readonly polarCustomerId?: string;
      readonly customerEmail?: string;
      readonly expiresAt?: number;
      readonly eventTimestampMs?: number;
    }
  | {
      readonly kind: "subscription.canceled";
      readonly eventType: "subscription.canceled";
      readonly polarSubscriptionId: string;
      readonly status: string;
      readonly userId?: string;
      readonly polarCustomerId?: string;
      readonly expiresAt?: number;
      readonly eventTimestampMs?: number;
    }
  | {
      readonly kind: "subscription.revoked";
      readonly eventType: "subscription.revoked";
      readonly polarSubscriptionId: string;
      readonly status: string;
      readonly userId?: string;
      readonly polarCustomerId?: string;
      readonly expiresAt?: number;
      readonly eventTimestampMs?: number;
    }
  | {
      readonly kind: "ignored";
      readonly eventType: string;
    };

export type ParsePolarWebhookEventResult =
  | {
      readonly ok: true;
      readonly event: ParsedPolarWebhookEvent;
    }
  | {
      readonly ok: false;
      readonly reason: "invalid_json" | "invalid_payload";
      readonly message: string;
    };

const WHSEC_PREFIX = "whsec_";
const textEncoder = new TextEncoder();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readHeader(
  headers: WebhookHeaderSource,
  name: string,
): string | undefined {
  if (headers instanceof Headers) {
    const value = headers.get(name);
    return value ?? undefined;
  }

  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  const trimmed = value.trim();
  if (trimmed.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    return null;
  }
  try {
    const binary = globalThis.atob(trimmed);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeWebhookSecret(secret: string): Uint8Array<ArrayBuffer> | null {
  const trimmed = secret.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Standard Webhooks secrets prefixed with `whsec_` are base64-encoded key bytes;
  // raw and `polar_whs_...` secrets are UTF-8 encoded directly.
  if (trimmed.startsWith(WHSEC_PREFIX)) {
    const decoded = decodeBase64(trimmed.slice(WHSEC_PREFIX.length));
    if (!decoded || decoded.length === 0) {
      return null;
    }
    return decoded;
  }

  const encoded = textEncoder.encode(trimmed);
  const copy = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  copy.set(encoded);
  return copy;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function verifyPolarWebhookSignature(
  input: VerifyPolarWebhookInput,
): Promise<PolarWebhookVerifyResult> {
  const webhookId = readHeader(input.headers, "webhook-id")?.trim();
  const webhookTimestampRaw = readHeader(
    input.headers,
    "webhook-timestamp",
  )?.trim();
  const webhookSignature = readHeader(
    input.headers,
    "webhook-signature",
  )?.trim();

  if (!webhookId || !webhookTimestampRaw || !webhookSignature) {
    return {
      ok: false,
      reason: "missing_headers",
      message: "Missing required Standard Webhooks headers.",
    };
  }

  if (!/^\d+$/.test(webhookTimestampRaw)) {
    return {
      ok: false,
      reason: "invalid_timestamp",
      message: "Invalid webhook-timestamp header.",
    };
  }

  const webhookTimestamp = Number.parseInt(webhookTimestampRaw, 10);
  if (!Number.isSafeInteger(webhookTimestamp)) {
    return {
      ok: false,
      reason: "invalid_timestamp",
      message: "Invalid webhook-timestamp header.",
    };
  }

  const nowMs = input.nowMs ?? Date.now();
  const toleranceSeconds =
    input.toleranceSeconds ?? POLAR_WEBHOOK_TOLERANCE_SECONDS;
  const deltaMs = Math.abs(nowMs - webhookTimestamp * 1000);
  if (deltaMs > toleranceSeconds * 1000) {
    return {
      ok: false,
      reason: "timestamp_out_of_range",
      message: "Webhook timestamp is outside the allowed replay window.",
    };
  }

  const secretBytes = decodeWebhookSecret(input.secret);
  if (!secretBytes) {
    return {
      ok: false,
      reason: "invalid_secret",
      message: "Webhook secret is invalid.",
    };
  }

  const signedPayload = `${webhookId}.${webhookTimestampRaw}.${input.rawBody}`;
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expectedMacBuffer = await globalThis.crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    textEncoder.encode(signedPayload),
  );
  const expectedMac = new Uint8Array(expectedMacBuffer);

  const signatureTokens = webhookSignature.split(/\s+/).filter(Boolean);
  for (const token of signatureTokens) {
    const commaIndex = token.indexOf(",");
    if (commaIndex <= 0) {
      continue;
    }
    const version = token.slice(0, commaIndex);
    if (version !== "v1") {
      continue;
    }
    const candidateBytes = decodeBase64(token.slice(commaIndex + 1));
    if (candidateBytes && timingSafeEqualBytes(expectedMac, candidateBytes)) {
      return {
        ok: true,
        webhookId,
        webhookTimestamp,
      };
    }
  }

  return {
    ok: false,
    reason: "invalid_signature",
    message: "Webhook signature verification failed.",
  };
}

function readOptionalNonEmptyString(
  obj: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = obj[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseProductKindValue(value: unknown): PolarProductKind | undefined {
  if (
    value === "host_pass" ||
    value === "credits_100" ||
    value === "credits_500"
  ) {
    return value;
  }
  return undefined;
}

function matchProductKind(
  productId: string | undefined,
  productIdMap: PolarProductIdMap | undefined,
): PolarProductKind | undefined {
  if (!productId) {
    return undefined;
  }
  switch (productId) {
    case productIdMap?.hostPassProductId:
      return "host_pass";
    case productIdMap?.credits100ProductId:
      return "credits_100";
    case productIdMap?.credits500ProductId:
      return "credits_500";
    default:
      return undefined;
  }
}

function resolveProductKind(
  metadata: Record<string, unknown> | null,
  productId: string | undefined,
  productIdMap?: PolarProductIdMap,
): PolarProductKind | undefined {
  const hasConfiguredProducts = Object.values(productIdMap ?? {}).some(Boolean);
  if (productId || hasConfiguredProducts) {
    return matchProductKind(productId, productIdMap);
  }
  return parseProductKindValue(metadata?.productKind);
}

function parseTimestampMs(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

function extractCustomerId(data: Record<string, unknown>): string | undefined {
  const direct = readOptionalNonEmptyString(data, "customer_id");
  if (direct) {
    return direct;
  }
  const customer = data.customer;
  if (isPlainObject(customer)) {
    return readOptionalNonEmptyString(customer, "id");
  }
  return undefined;
}

function extractProductId(data: Record<string, unknown>): string | undefined {
  const direct = readOptionalNonEmptyString(data, "product_id");
  if (direct) {
    return direct;
  }
  const product = data.product;
  if (isPlainObject(product)) {
    return readOptionalNonEmptyString(product, "id");
  }
  return undefined;
}

function extractUserId(
  data: Record<string, unknown>,
  metadata: Record<string, unknown> | null,
): string | undefined {
  if (metadata) {
    const fromMeta = readOptionalNonEmptyString(metadata, "userId");
    if (fromMeta) {
      return fromMeta;
    }
  }
  const customer = data.customer;
  if (isPlainObject(customer)) {
    const externalId = readOptionalNonEmptyString(customer, "external_id");
    if (externalId) {
      return externalId;
    }
  }
  return undefined;
}

function extractCustomerEmail(
  data: Record<string, unknown>,
): string | undefined {
  return isPlainObject(data.customer)
    ? readOptionalNonEmptyString(data.customer, "email")
    : undefined;
}

function extractSubscriptionPeriodEnd(
  data: Record<string, unknown>,
): number | undefined {
  return isPlainObject(data.subscription)
    ? parseTimestampMs(data.subscription.current_period_end)
    : undefined;
}

function readAmountCents(
  data: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function resolveRefundedFraction(
  data: Record<string, unknown>,
): number | undefined {
  if (data.status === "refunded") {
    return 1;
  }
  const refunded = readAmountCents(data, "refunded_amount");
  const net = readAmountCents(data, "net_amount");
  if (refunded === undefined || net === undefined || net === 0) {
    return undefined;
  }
  return Math.min(1, refunded / net);
}

export function parsePolarWebhookEvent(
  rawBody: string,
  productIdMap?: PolarProductIdMap,
): ParsePolarWebhookEventResult {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody);
  } catch {
    return {
      ok: false,
      reason: "invalid_json",
      message: "Webhook body must be valid JSON.",
    };
  }

  if (!isPlainObject(decoded)) {
    return {
      ok: false,
      reason: "invalid_payload",
      message: "Webhook payload must be a JSON object.",
    };
  }

  const eventType = readOptionalNonEmptyString(decoded, "type");
  if (!eventType) {
    return {
      ok: false,
      reason: "invalid_payload",
      message: "Webhook payload is missing event type.",
    };
  }

  const data = decoded.data;
  if (!isPlainObject(data)) {
    return {
      ok: false,
      reason: "invalid_payload",
      message: "Webhook payload is missing data object.",
    };
  }

  const metadata = isPlainObject(data.metadata) ? data.metadata : null;
  const userId = extractUserId(data, metadata);
  const polarCustomerId = extractCustomerId(data);
  const customerEmail = extractCustomerEmail(data);
  const productId = extractProductId(data);
  const productKind = resolveProductKind(metadata, productId, productIdMap);

  switch (eventType) {
    case "order.paid": {
      const orderId = readOptionalNonEmptyString(data, "id");
      if (!orderId) {
        return {
          ok: false,
          reason: "invalid_payload",
          message: "order.paid payload is missing data.id.",
        };
      }
      const polarSubscriptionId = readOptionalNonEmptyString(
        data,
        "subscription_id",
      );
      return {
        ok: true,
        event: {
          kind: "order.paid",
          eventType: "order.paid",
          orderId,
          userId,
          productKind,
          productId,
          polarCustomerId,
          polarSubscriptionId,
          periodEnd: extractSubscriptionPeriodEnd(data),
          customerEmail,
          amountCents: readAmountCents(data, "net_amount"),
        },
      };
    }

    case "order.refunded": {
      const orderId = readOptionalNonEmptyString(data, "id");
      if (!orderId) {
        return {
          ok: false,
          reason: "invalid_payload",
          message: "order.refunded payload is missing data.id.",
        };
      }
      return {
        ok: true,
        event: {
          kind: "order.refunded",
          eventType: "order.refunded",
          orderId,
          userId,
          productKind,
          productId,
          polarCustomerId,
          polarSubscriptionId: readOptionalNonEmptyString(
            data,
            "subscription_id",
          ),
          periodEnd: extractSubscriptionPeriodEnd(data),
          customerEmail,
          refundedFraction: resolveRefundedFraction(data),
        },
      };
    }

    case "subscription.active":
    case "subscription.updated": {
      const polarSubscriptionId = readOptionalNonEmptyString(data, "id");
      if (!polarSubscriptionId) {
        return {
          ok: false,
          reason: "invalid_payload",
          message: `${eventType} payload is missing data.id.`,
        };
      }
      const status =
        readOptionalNonEmptyString(data, "status") ??
        (eventType === "subscription.active" ? "active" : "unknown");
      const expiresAt = parseTimestampMs(data.current_period_end);
      const eventTimestampMs =
        parseTimestampMs(data.modified_at) ??
        parseTimestampMs(data.updated_at) ??
        parseTimestampMs(data.created_at);

      const base = {
        polarSubscriptionId,
        status,
        userId,
        productKind: matchProductKind(productId, productIdMap),
        productId,
        polarCustomerId,
        customerEmail,
        expiresAt,
        eventTimestampMs,
      };

      return {
        ok: true,
        event:
          eventType === "subscription.active"
            ? {
                kind: "subscription.active",
                eventType: "subscription.active",
                ...base,
              }
            : {
                kind: "subscription.updated",
                eventType: "subscription.updated",
                ...base,
              },
      };
    }

    case "subscription.canceled":
    case "subscription.revoked": {
      const polarSubscriptionId = readOptionalNonEmptyString(data, "id");
      if (!polarSubscriptionId) {
        return {
          ok: false,
          reason: "invalid_payload",
          message: `${eventType} payload is missing data.id.`,
        };
      }
      const status =
        readOptionalNonEmptyString(data, "status") ??
        (eventType === "subscription.canceled" ? "canceled" : "revoked");
      const expiresAt = parseTimestampMs(data.current_period_end);
      const eventTimestampMs =
        parseTimestampMs(data.modified_at) ??
        parseTimestampMs(data.updated_at) ??
        parseTimestampMs(data.created_at);

      const base = {
        polarSubscriptionId,
        status,
        userId,
        polarCustomerId,
        expiresAt,
        eventTimestampMs,
      };

      return {
        ok: true,
        event:
          eventType === "subscription.canceled"
            ? {
                kind: "subscription.canceled",
                eventType: "subscription.canceled",
                ...base,
              }
            : {
                kind: "subscription.revoked",
                eventType: "subscription.revoked",
                ...base,
              },
      };
    }

    default:
      return {
        ok: true,
        event: {
          kind: "ignored",
          eventType,
        },
      };
  }
}
