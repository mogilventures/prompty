import { HOST_PASS_PERIOD_IMAGE_CREDITS } from "./polarWebhook";

export const DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT = 1000;
export const DEFAULT_DAILY_PAID_GLOBAL_IMAGE_LIMIT = 5000;
export const DEFAULT_DAILY_HOST_IMAGE_LIMIT = 40;
export const DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT = 120;
export const DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT = 240;

export type HostPlan = "free" | "host_pass" | "credits";
export type CreditSource = "host_pass" | "prepaid";

export interface HostEntitlementSnapshot {
  plan: HostPlan;
  creditBalance: number;
  passCreditBalance?: number;
  expiresAt?: number;
}

export interface QuotaLimitsConfig {
  dailyGlobalImageLimit: number;
  dailyPaidGlobalImageLimit: number;
  dailyHostImageLimit: number;
  dailyGuestSoloImageLimit?: number;
  dailyGuestHostImageLimit?: number;
}

export interface QuotaEnv {
  DAILY_GLOBAL_IMAGE_LIMIT?: string;
  DAILY_PAID_GLOBAL_IMAGE_LIMIT?: string;
  DAILY_HOST_IMAGE_LIMIT?: string;
  DAILY_GUEST_SOLO_IMAGE_LIMIT?: string;
  DAILY_GUEST_HOST_IMAGE_LIMIT?: string;
}

export type QuotaBlockReason =
  | "global_daily_limit"
  | "paid_global_daily_limit"
  | "host_daily_limit"
  | "guest_solo_daily_limit"
  | "guest_host_daily_limit";

export type QuotaDecision =
  | {
      allowed: true;
      remaining: number;
      globalRemaining: number;
      hostRemaining: number;
      usesCredit: boolean;
      creditSource?: CreditSource;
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
  isGuestSolo?: boolean;
  guestSoloUsedToday?: number;
  isGuestHost?: boolean;
  guestHostUsedToday?: number;
}

export interface GameQuotaShortfall {
  reason: QuotaBlockReason;
  requiredImages: number;
  remainingImages: number;
  message: string;
}

const BLOCK_MESSAGES: Readonly<Record<QuotaBlockReason, string>> = {
  global_daily_limit:
    "Free image capacity is used up for today. A Party Pack keeps your room playing, or try again after 00:00 UTC.",
  paid_global_daily_limit:
    "Image generation is at capacity for today. Your credits are safe. Please try again after 00:00 UTC.",
  host_daily_limit:
    "Host image allowance used up for today. Grab a Party Pack or try again after 00:00 UTC.",
  guest_solo_daily_limit:
    "Daily free solo game image limit reached. Sign in with email to host your own game or try again after 00:00 UTC.",
  guest_host_daily_limit:
    "Daily free guest hosting image limit reached. Sign in with email to host your own game or try again after 00:00 UTC.",
};

export function getUtcDayKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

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

export function parseQuotaConfig(env: QuotaEnv): Required<QuotaLimitsConfig> {
  return {
    dailyGlobalImageLimit: parseNonNegativeIntEnv(
      env.DAILY_GLOBAL_IMAGE_LIMIT,
      DEFAULT_DAILY_GLOBAL_IMAGE_LIMIT,
    ),
    dailyPaidGlobalImageLimit: parseNonNegativeIntEnv(
      env.DAILY_PAID_GLOBAL_IMAGE_LIMIT,
      DEFAULT_DAILY_PAID_GLOBAL_IMAGE_LIMIT,
    ),
    dailyHostImageLimit: parseNonNegativeIntEnv(
      env.DAILY_HOST_IMAGE_LIMIT,
      DEFAULT_DAILY_HOST_IMAGE_LIMIT,
    ),
    dailyGuestSoloImageLimit: parseNonNegativeIntEnv(
      env.DAILY_GUEST_SOLO_IMAGE_LIMIT,
      DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT,
    ),
    dailyGuestHostImageLimit: parseNonNegativeIntEnv(
      env.DAILY_GUEST_HOST_IMAGE_LIMIT,
      DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT,
    ),
  };
}

export function getQuotaLimitsConfig(): QuotaLimitsConfig {
  return parseQuotaConfig({
    DAILY_GLOBAL_IMAGE_LIMIT: process.env.DAILY_GLOBAL_IMAGE_LIMIT,
    DAILY_PAID_GLOBAL_IMAGE_LIMIT: process.env.DAILY_PAID_GLOBAL_IMAGE_LIMIT,
    DAILY_HOST_IMAGE_LIMIT: process.env.DAILY_HOST_IMAGE_LIMIT,
    DAILY_GUEST_SOLO_IMAGE_LIMIT: process.env.DAILY_GUEST_SOLO_IMAGE_LIMIT,
    DAILY_GUEST_HOST_IMAGE_LIMIT: process.env.DAILY_GUEST_HOST_IMAGE_LIMIT,
  });
}

export function isHostPassActive(
  entitlement: HostEntitlementSnapshot | null,
  now: number,
): boolean {
  return (
    entitlement?.plan === "host_pass" &&
    (entitlement.expiresAt === undefined || entitlement.expiresAt > now)
  );
}

export function getPassCreditBalance(
  entitlement: HostEntitlementSnapshot | null,
  now: number,
): number {
  if (!entitlement || !isHostPassActive(entitlement, now)) {
    return 0;
  }
  return Math.max(
    0,
    entitlement.passCreditBalance ?? HOST_PASS_PERIOD_IMAGE_CREDITS,
  );
}

export function isPaidHost(
  entitlement: HostEntitlementSnapshot | null,
  now: number,
): boolean {
  return (
    isHostPassActive(entitlement, now) || (entitlement?.creditBalance ?? 0) > 0
  );
}

function resolveHostAllowance(input: QuotaEvaluationInput): {
  hostRemaining: number;
  creditSource?: CreditSource;
} {
  const dailyRemaining = Math.max(
    0,
    input.config.dailyHostImageLimit - Math.max(0, input.hostUsedToday),
  );
  const passCredits = getPassCreditBalance(input.entitlement, input.now);
  const prepaidCredits = Math.max(0, input.entitlement?.creditBalance ?? 0);
  const hostRemaining = dailyRemaining + passCredits + prepaidCredits;

  if (dailyRemaining > 0 || hostRemaining === 0) {
    return { hostRemaining };
  }
  return {
    hostRemaining,
    creditSource: passCredits > 0 ? "host_pass" : "prepaid",
  };
}

function resolveQuotaPool(input: QuotaEvaluationInput): {
  poolRemaining: number;
  poolBlockReason: QuotaBlockReason;
} {
  const { config } = input;
  if (input.isGuestSolo) {
    const limit =
      config.dailyGuestSoloImageLimit ?? DEFAULT_DAILY_GUEST_SOLO_IMAGE_LIMIT;
    return {
      poolRemaining: Math.max(
        0,
        limit - Math.max(0, input.guestSoloUsedToday ?? 0),
      ),
      poolBlockReason: "guest_solo_daily_limit",
    };
  }

  if (input.isGuestHost) {
    const limit =
      config.dailyGuestHostImageLimit ?? DEFAULT_DAILY_GUEST_HOST_IMAGE_LIMIT;
    return {
      poolRemaining: Math.max(
        0,
        limit - Math.max(0, input.guestHostUsedToday ?? 0),
      ),
      poolBlockReason: "guest_host_daily_limit",
    };
  }

  const isPaid = isPaidHost(input.entitlement, input.now);
  const limit = isPaid
    ? config.dailyPaidGlobalImageLimit
    : config.dailyGlobalImageLimit;
  return {
    poolRemaining: Math.max(0, limit - Math.max(0, input.globalUsedToday)),
    poolBlockReason: isPaid ? "paid_global_daily_limit" : "global_daily_limit",
  };
}

export function evaluateGenerationQuota(
  input: QuotaEvaluationInput,
): QuotaDecision {
  const { poolRemaining, poolBlockReason } = resolveQuotaPool(input);
  const { hostRemaining, creditSource } = resolveHostAllowance(input);

  if (input.cacheHit) {
    return {
      allowed: true,
      remaining: Math.min(poolRemaining, hostRemaining),
      globalRemaining: poolRemaining,
      hostRemaining,
      usesCredit: false,
      cacheHitExempt: true,
    };
  }

  if (hostRemaining <= 0 || poolRemaining <= 0) {
    const reason = hostRemaining <= 0 ? "host_daily_limit" : poolBlockReason;
    return {
      allowed: false,
      reason,
      remaining: 0,
      globalRemaining: poolRemaining,
      hostRemaining,
      message: BLOCK_MESSAGES[reason],
    };
  }

  return {
    allowed: true,
    remaining: Math.min(poolRemaining, hostRemaining),
    globalRemaining: poolRemaining,
    hostRemaining,
    usesCredit: creditSource !== undefined,
    creditSource,
    cacheHitExempt: false,
  };
}

export function findGameQuotaShortfall(
  input: QuotaEvaluationInput,
  requiredImages: number,
): GameQuotaShortfall | null {
  const decision = evaluateGenerationQuota(input);
  if (decision.remaining >= requiredImages) {
    return null;
  }

  const base = { requiredImages, remainingImages: decision.remaining };
  if (decision.allowed === false) {
    return { ...base, reason: decision.reason, message: decision.message };
  }
  if (decision.hostRemaining >= requiredImages) {
    const { poolBlockReason } = resolveQuotaPool(input);
    return {
      ...base,
      reason: poolBlockReason,
      message: BLOCK_MESSAGES[poolBlockReason],
    };
  }
  return {
    ...base,
    reason: "host_daily_limit",
    message: `This game needs up to ${requiredImages} images and you have ${decision.remaining} left. Lower the rounds, grab a Party Pack, or try again after 00:00 UTC.`,
  };
}
