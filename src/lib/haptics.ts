/**
 * Web-first haptic feedback helper backed by the Vibration API.
 *
 * Safely no-ops in environments without `navigator.vibrate` (desktop browsers,
 * iOS Safari, SSR) or when vibration is blocked outside a user gesture.
 */

export const ImpactStyle = {
  Light: "LIGHT",
  Medium: "MEDIUM",
  Heavy: "HEAVY",
} as const;

export type ImpactStyle = (typeof ImpactStyle)[keyof typeof ImpactStyle];

const HAPTIC_DURATION_MS: Record<ImpactStyle, number> = {
  [ImpactStyle.Light]: 50,
  [ImpactStyle.Medium]: 100,
  [ImpactStyle.Heavy]: 200,
};

export function triggerWebHaptic(
  style: ImpactStyle = ImpactStyle.Light,
): void {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return;
  }

  try {
    navigator.vibrate(HAPTIC_DURATION_MS[style]);
  } catch {
    // Browsers may reject vibration calls outside an active user gesture.
  }
}
