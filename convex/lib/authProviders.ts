import type { AuthProviderConfig } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import { ResendOTP } from "../ResendOTP";

export const E2E_PASSWORD_AUTH_ENV_VAR = "ENABLE_E2E_PASSWORD_AUTH";

export const E2E_PASSWORD_PROVIDER_ID = "password";

type Env = Record<string, string | undefined>;

export function isE2EPasswordAuthEnabled(env: Env): boolean {
  return env[E2E_PASSWORD_AUTH_ENV_VAR] === "true";
}

export function buildAuthProviders(env: Env): AuthProviderConfig[] {
  if (!isE2EPasswordAuthEnabled(env)) {
    return [ResendOTP];
  }
  return [ResendOTP, Password({ id: E2E_PASSWORD_PROVIDER_ID })];
}
