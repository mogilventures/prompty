import { describe, it, expect } from "vitest";
import { getSafeStripeUrl } from "../externalUrls";

describe("getSafeStripeUrl", () => {
  it("allows https URLs on trusted Stripe hosts", () => {
    expect(getSafeStripeUrl("https://buy.stripe.com/test_123")).toBe(
      "https://buy.stripe.com/test_123"
    );
    expect(getSafeStripeUrl("https://checkout.stripe.com/c/pay/cs_test")).toBe(
      "https://checkout.stripe.com/c/pay/cs_test"
    );
    expect(getSafeStripeUrl("https://stripe.com/payments")).toBe(
      "https://stripe.com/payments"
    );
  });

  it("rejects non-https, non-Stripe, spoofing, and credentialed URLs", () => {
    expect(getSafeStripeUrl(undefined)).toBeNull();
    expect(getSafeStripeUrl("")).toBeNull();
    expect(getSafeStripeUrl("http://buy.stripe.com/test_123")).toBeNull();
    expect(getSafeStripeUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeStripeUrl("https://example.com/pay")).toBeNull();
    expect(getSafeStripeUrl("https://buy.stripe.com.evil.com/pay")).toBeNull();
    expect(getSafeStripeUrl("https://evil-stripe.com/pay")).toBeNull();
    expect(getSafeStripeUrl("https://user:pass@buy.stripe.com/test")).toBeNull();
  });
});
