import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import {
  Check,
  Coins,
  Crown,
  Loader2,
  Lock,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { cn } from "@/lib/utils";

export type BillingProductKind = "host_pass" | "credits_100" | "credits_500";

export interface HostPassCardProps {
  className?: string;
  successUrl?: string;
}

const BUTTON_MOTION_CLASSES =
  "transition-[transform,border-color,background-color,color] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-px active:scale-[0.96] motion-reduce:transform-none motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-55";

function formatRenewalDate(timestampMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(timestampMs));
}

export function HostPassCard({ className, successUrl }: HostPassCardProps) {
  const entitlement = useQuery(api.billingMutations.getMyEntitlement);
  const createCheckoutSession = useAction(api.billing.createCheckoutSession);

  const [pendingProduct, setPendingProduct] =
    useState<BillingProductKind | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const isLoadingEntitlement = entitlement === undefined;
  const isBillingConfigured = entitlement?.isBillingConfigured ?? false;
  const isGuest = entitlement === null || entitlement?.isAnonymous === true;
  const currentPlan = entitlement?.plan ?? "free";
  const creditBalance = entitlement?.creditBalance ?? 0;
  const expiresAt = entitlement?.expiresAt ?? null;
  const checkoutDisabled =
    isLoadingEntitlement ||
    !isBillingConfigured ||
    isGuest ||
    pendingProduct !== null;

  const handleCheckout = async (productKind: BillingProductKind) => {
    if (checkoutDisabled) {
      return;
    }

    setPendingProduct(productKind);
    setCheckoutError(null);

    try {
      const resolvedSuccessUrl =
        successUrl ??
        (typeof window !== "undefined"
          ? `${window.location.origin}/app/dashboard?checkout=success`
          : undefined);

      const result = await createCheckoutSession({
        productKind,
        successUrl: resolvedSuccessUrl,
      });

      if (!result.ok) {
        setCheckoutError(result.error);
        toast.error(result.error);
        return;
      }

      window.location.assign(result.checkoutUrl);
    } catch {
      const fallbackMessage =
        "Unable to start checkout right now. Please try again.";
      setCheckoutError(fallbackMessage);
      toast.error(fallbackMessage);
    } finally {
      setPendingProduct(null);
    }
  };

  return (
    <section
      aria-labelledby="host-billing-heading"
      className={cn("space-y-4", className)}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="host-billing-heading"
            className="font-display text-sm tracking-wide text-foreground sm:text-base"
          >
            HOST PLANS &amp; CREDITS
          </h2>
          <p className="mt-1 text-base text-muted-foreground">
            Only the room host needs allowance. Friends you invite always play
            free.
          </p>
        </div>

        {!isLoadingEntitlement && !isBillingConfigured && (
          <span className="inline-flex items-center gap-1.5 rounded-none border-2 border-warning bg-warning/15 px-3 py-1 font-display text-[10px] tracking-wide text-foreground">
            <Lock
              className="h-3 w-3 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            Billing activates at launch
          </span>
        )}
      </div>

      {!isLoadingEntitlement && isGuest && (
        <div
          role="status"
          className="rounded-none border-2 border-border bg-muted/60 px-4 py-2.5 text-sm text-foreground"
        >
          Sign in with email to purchase a Host Pass or credit pack.
        </div>
      )}

      {checkoutError && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-none border-2 border-destructive bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {checkoutError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Tier 1: Free Host */}
        <Card
          className={cn(
            "flex flex-col border-border",
            currentPlan === "free" && "border-foreground",
          )}
        >
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-display text-xs text-foreground">
                <Sparkles
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                FREE HOST
              </span>
              {currentPlan === "free" && !isLoadingEntitlement && (
                <span className="rounded-none border border-foreground px-2 py-0.5 font-display text-[9px] tracking-wider text-foreground">
                  ACTIVE
                </span>
              )}
            </div>
            <CardTitle className="pt-2 font-display text-lg tabular-nums">
              30 imgs/day
            </CardTitle>
            <CardDescription className="text-base">
              Always free · resets daily at 00:00 UTC
            </CardDescription>
          </CardHeader>

          <CardContent className="flex-1 space-y-2.5 text-base">
            <ul className="space-y-2">
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>30 fresh AI images per day</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Invited friends join &amp; play free</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Cached prompts never use quota</span>
              </li>
            </ul>
          </CardContent>

          <CardFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disableAnimations
              disabled
              className={cn("w-full text-xs", BUTTON_MOTION_CLASSES)}
            >
              {currentPlan === "free" ? "Current Plan" : "Included Free"}
            </Button>
          </CardFooter>
        </Card>

        {/* Tier 2: Host Pass */}
        <Card className="flex flex-col border-primary bg-card">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-display text-xs text-primary">
                <Crown
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                HOST PASS
              </span>
              <span className="rounded-none border border-primary bg-primary/15 px-2 py-0.5 font-display text-[9px] tracking-wider text-primary">
                {currentPlan === "host_pass" ? "ACTIVE PASS" : "PARTY NIGHT"}
              </span>
            </div>
            <CardTitle className="pt-2 font-display text-lg tabular-nums">
              250 imgs/day
            </CardTitle>
            <CardDescription className="text-base">
              {currentPlan === "host_pass" && expiresAt !== null
                ? `Active · renews ${formatRenewalDate(expiresAt)}`
                : "Monthly subscription via Polar.sh"}
            </CardDescription>
          </CardHeader>

          <CardContent className="flex-1 space-y-2.5 text-base">
            <ul className="space-y-2">
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>250 fresh AI images every day</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Built for 8-player multi-round nights</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Cancel anytime; keeps unused credits</span>
              </li>
            </ul>
          </CardContent>

          <CardFooter className="pt-2">
            <Button
              type="button"
              variant="neon"
              disableAnimations
              disabled={checkoutDisabled || currentPlan === "host_pass"}
              onClick={() => handleCheckout("host_pass")}
              className={cn(
                "w-full border-primary ps-3.5 pe-4 text-xs",
                BUTTON_MOTION_CLASSES,
              )}
            >
              {pendingProduct === "host_pass" ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Opening Checkout…
                </>
              ) : currentPlan === "host_pass" ? (
                "Host Pass Active"
              ) : !isBillingConfigured && !isLoadingEntitlement ? (
                "Activates at Launch"
              ) : (
                <>
                  <Zap
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Get Host Pass
                </>
              )}
            </Button>
          </CardFooter>
        </Card>

        {/* Tier 3: Credit Packs */}
        <Card
          className={cn(
            "flex flex-col border-border",
            currentPlan === "credits" && "border-accent",
          )}
        >
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-display text-xs text-accent">
                <Coins
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                CREDIT PACKS
              </span>
              {creditBalance > 0 && (
                <span className="rounded-none border border-accent bg-accent/15 px-2 py-0.5 font-display text-[9px] tabular-nums tracking-wider text-foreground">
                  {creditBalance} BAL
                </span>
              )}
            </div>
            <CardTitle className="pt-2 font-display text-lg tabular-nums">
              100 / 500
            </CardTitle>
            <CardDescription className="text-base">
              One-time packs · credits never expire
            </CardDescription>
          </CardHeader>

          <CardContent className="flex-1 space-y-2.5 text-base">
            <ul className="space-y-2">
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-accent"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Never expire across game nights</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-accent"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Used only after daily free quota</span>
              </li>
              <li className="flex items-start gap-2">
                <Check
                  className="mt-1 h-4 w-4 shrink-0 text-accent"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Stacks cleanly with Host Pass</span>
              </li>
            </ul>
          </CardContent>

          <CardFooter className="grid grid-cols-2 gap-2 pt-2">
            <Button
              type="button"
              variant="default"
              disableAnimations
              disabled={checkoutDisabled}
              onClick={() => handleCheckout("credits_100")}
              className={cn(
                "w-full px-2 text-[11px] tabular-nums",
                BUTTON_MOTION_CLASSES,
              )}
            >
              {pendingProduct === "credits_100" ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                "+100 Credits"
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              disableAnimations
              disabled={checkoutDisabled}
              onClick={() => handleCheckout("credits_500")}
              className={cn(
                "w-full px-2 text-[11px] tabular-nums",
                BUTTON_MOTION_CLASSES,
              )}
            >
              {pendingProduct === "credits_500" ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                "+500 Credits"
              )}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}
