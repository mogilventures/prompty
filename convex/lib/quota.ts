/**
 * Pure image generation quota and Polar-ready entitlement evaluation.
 *
 * All time, usage, entitlement, and configuration inputs are explicit so
 * decisions are deterministic and testable in any runtime (Convex V8, Node, Vitest).
 */

export const DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT = 200;
export const DEFAULT_DAILY_HOST_IMAGE_LIMIT = 30;

export type HostPlan = "free" | "host_pass" | "credits";

export interface HostEntitlementSnapshot {
  plan: HostPlan;
  dailyImageLimit: number;
  creditBalance: number;
  expiresAt?: number;
}

export interface QuotaLimitsConfig {
  dailyGlobalImageLimit: number;
  dailyHostImageLimit: number;
}

export interface QuotaEnv {
  DAILY_GLOBAL_IMAGE_LIMIT?: string;
  DAILY_HOST_IMAGE_LIMIT?: string;
}

export type QuotaBlockReason = "global_daily_limit" | "host_daily_limit";

export type QuotaDecision =
  | {
      allowed: true;
      remaining: number;
      globalRemaining: number;
      hostRemaining: number;
      usesCredit: boolean;
      cacheHitExempt: boolean;
    }
  | {
      allowed: false;
      reason: QuotaBlockReason;
      remaining: 0;
      globalRemaining: number;
      hostRemaining: number;
      message: string;
    };

export interface QuotaEvaluationInput {
  globalUsedToday: number;
  hostUsedToday: number;
  entitlement: HostEntitlementSnapshot | null;
  config: QuotaLimitsConfig;
  now: number;
  cacheHit?: boolean;
}

/**
 * Format a UTC day key (`YYYY-MM-DD`) from an epoch timestamp in milliseconds.
 */
export function getUtcDayKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

/**
 * Parse a non-negative integer env var, allowing `0` as an explicit kill switch.
 * Falls back to `fallback` when unset or malformed.
 */
export function parseNonNegativeIntEnv(
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

/**
 * Parse global and default per-host daily image limits from environment variables.
 */
export function parseQuotaConfig(env: QuotaEnv): QuotaLimitsConfig {
  return {
    dailyGlobalImageLimit: parseNonNegativeIntEnv(
      env.DAILY_GLOBAL_IMAGE_LIMIT,
      DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
    ),
    dailyHostImageLimit: parseNonNegativeIntEnv(
      env.DAILY_HOST_IMAGE_LIMIT,
      DEFAULT_DAILY_HOST_IMAGE_LIMIT,
    ),
  };
}

function isEntitlementExpired(
  entitlement: HostEntitlementSnapshot,
  now: number,
): boolean {
  return entitlement.expiresAt !== undefined && entitlement.expiresAt <= now;
}

/**
 * Compute remaining host allowance and whether the next image will consume a prepaid credit.
 */
function resolveHostAllowance(
  hostUsedToday: number,
  entitlement: HostEntitlementSnapshot | null,
  defaultHostDailyLimit: number,
  now: number,
): { hostRemaining: number; usesCredit: boolean } {
  const safeHostUsed = Math.max(0, hostUsedToday);

  if (!entitlement) {
    return {
      hostRemaining: Math.max(0, defaultHostDailyLimit - safeHostUsed),
      usesCredit: false,
    };
  }

  const expired = isEntitlementExpired(entitlement, now);

  if (entitlement.plan === "free" || expired) {
    const dailyLimit =
      entitlement.plan === "free"
        ? Math.max(0, entitlement.dailyImageLimit)
        : defaultHostDailyLimit;
    return {
      hostRemaining: Math.max(0, dailyLimit - safeHostUsed),
      usesCredit: false,
    };
  }

  if (entitlement.plan === "host_pass") {
    const dailyLimit = Math.max(0, entitlement.dailyImageLimit);
    return {
      hostRemaining: Math.max(0, dailyLimit - safeHostUsed),
      usesCredit: false,
    };
  }

  // `credits` plan: daily allowance is consumed first; once exhausted, prepaid credits cover additional images.
  const dailyLimit = Math.max(0, entitlement.dailyImageLimit);
  const dailyRemaining = Math.max(0, dailyLimit - safeHostUsed);
  const availableCredits = Math.max(0, entitlement.creditBalance);

  return {
    hostRemaining: dailyRemaining + availableCredits,
    usesCredit: dailyRemaining === 0 && availableCredits > 0,
  };
}

/**
 * Evaluate whether an image generation is allowed under global and host daily quotas.
 *
 * Cache hits never consume external provider quota and are always allowed.
 */
export function evaluateGenerationQuota(
  input: QuotaEvaluationInput,
): QuotaDecision {
  const safeGlobalUsed = Math.max(0, input.globalUsedToday);
  const globalRemaining = Math.max(
    0,
    input.config.dailyGlobalImageLimit - safeGlobalUsed,
  );
  const { hostRemaining, usesCredit } = resolveHostAllowance(
    input.hostUsedToday,
    input.entitlement,
    input.config.dailyHostImageLimit,
    input.now,
  );

  if (input.cacheHit) {
    return {
      allowed: true,
      remaining: Math.min(globalRemaining, hostRemaining),
      globalRemaining,
      hostRemaining,
      usesCredit: false,
      cacheHitExempt: true,
    };
  }

  if (globalRemaining <= 0) {
    return {
      allowed: false,
      reason: "global_daily_limit",
      remaining: 0,
      globalRemaining: 0,
      hostRemaining,
      message:
        "Daily image generation limit reached across the game. Please try again tomorrow (UTC).",
    };
  }

  if (hostRemaining <= 0) {
    return {
      allowed: false,
      reason: "host_daily_limit",
      remaining: 0,
      globalRemaining,
      hostRemaining: 0,
      message:
        "Host daily image generation limit reached. Upgrade your host plan or try again tomorrow (UTC).",
    };
  }

  return {
    allowed: true,
    remaining: Math.min(globalRemaining, hostRemaining),
    globalRemaining,
    hostRemaining,
    usesCredit,
    cacheHitExempt: false,
  };
}
