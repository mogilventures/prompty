const ALLOWED_STRIPE_HOSTS = new Set([
  "buy.stripe.com",
  "checkout.stripe.com",
  "stripe.com",
]);

export function getSafeStripeUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_STRIPE_HOSTS.has(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
