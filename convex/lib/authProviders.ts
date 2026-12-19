import type { AuthProviderConfig } from "@convex-dev/auth/server";
import { Anonymous } from "@convex-dev/auth/providers/Anonymous";
import { Password } from "@convex-dev/auth/providers/Password";
import { ResendOTP } from "../ResendOTP";

/**
 * Name of the Convex environment variable that turns on the E2E-only
 * Password provider. Set it to exactly "true" on a dev or test deployment
 * (`npx convex env set ENABLE_E2E_PASSWORD_AUTH true`). Never set it on
 * production.
 */
export const E2E_PASSWORD_AUTH_ENV_VAR = "ENABLE_E2E_PASSWORD_AUTH";

/** ID of the E2E-only Password provider, used by `src/dev/TestLogin.tsx`. */
export const E2E_PASSWORD_PROVIDER_ID = "password";

/** ID of the Anonymous guest provider, used by `/join/:code`. */
export const ANONYMOUS_PROVIDER_ID = "anonymous";

type Env = Record<string, string | undefined>;

/**
 * True only when the deployment explicitly opts in to the E2E Password
 * provider. Fails closed: unset, empty or any value other than "true" keeps it
 * off, so a deployment that doesn't set the variable (production) only offers
 * email OTP and anonymous guest sessions.
 */
export function isE2EPasswordAuthEnabled(env: Env): boolean {
  return env[E2E_PASSWORD_AUTH_ENV_VAR] === "true";
}

/**
 * Auth providers for this deployment.
 *
 * Email OTP (`resend-otp`) for hosts and Anonymous (`anonymous`) for frictionless
 * guest joins are always on. The Password provider skips email verification, so
 * it is added only on deployments that opt in for E2E tests.
 */
export function buildAuthProviders(env: Env): AuthProviderConfig[] {
  const providers: AuthProviderConfig[] = [
    ResendOTP,
    Anonymous({ id: ANONYMOUS_PROVIDER_ID }),
  ];
  if (isE2EPasswordAuthEnabled(env)) {
    providers.push(Password({ id: E2E_PASSWORD_PROVIDER_ID }));
  }
  return providers;
}
