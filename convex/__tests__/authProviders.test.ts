import { describe, it, expect } from "vitest";
import {
  buildAuthProviders,
  isE2EPasswordAuthEnabled,
  E2E_PASSWORD_AUTH_ENV_VAR,
} from "../lib/authProviders";

function providerIds(env: Record<string, string | undefined>): string[] {
  return buildAuthProviders(env).map((provider) => {
    const config = typeof provider === "function" ? provider() : provider;
    const options = (config as { options?: { id?: string } }).options;
    return options?.id ?? config.id;
  });
}

describe("auth providers", () => {
  it("uses the env var name documented for deployments", () => {
    expect(E2E_PASSWORD_AUTH_ENV_VAR).toBe("ENABLE_E2E_PASSWORD_AUTH");
  });

  it("offers only email OTP when the E2E flag is unset (production)", () => {
    expect(isE2EPasswordAuthEnabled({})).toBe(false);
    expect(providerIds({})).toEqual(["resend-otp"]);
  });

  it.each(["", "false", "1", "TRUE", "yes", " true"])(
    "keeps the Password provider off for %j",
    (value) => {
      const env = { [E2E_PASSWORD_AUTH_ENV_VAR]: value };
      expect(isE2EPasswordAuthEnabled(env)).toBe(false);
      expect(providerIds(env)).toEqual(["resend-otp"]);
    },
  );

  it('adds the Password provider only when the flag is exactly "true"', () => {
    const env = { [E2E_PASSWORD_AUTH_ENV_VAR]: "true" };
    expect(isE2EPasswordAuthEnabled(env)).toBe(true);
    expect(providerIds(env)).toEqual(["resend-otp", "password"]);
  });
});
