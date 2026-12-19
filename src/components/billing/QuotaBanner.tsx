import { useQuery } from "convex/react";
import { Coins, Crown, Sparkles, Zap } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/8bit/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface QuotaBannerProps {
  className?: string;
  onUpgradeClick?: () => void;
}

function formatExpiryDate(timestampMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(timestampMs));
}

export function QuotaBanner({ className, onUpgradeClick }: QuotaBannerProps) {
  const entitlement = useQuery(api.billingMutations.getMyEntitlement);

  if (entitlement === undefined) {
    return (
      <div
        className={cn(
          "rounded-none border-2 border-border bg-card p-4",
          className,
        )}
        aria-busy="true"
        aria-label="Loading host image quota"
      >
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-48 rounded-none" />
          <Skeleton className="h-5 w-24 rounded-none" />
        </div>
        <Skeleton className="mt-3 h-2.5 w-full rounded-none" />
      </div>
    );
  }

  if (entitlement === null) {
    return null;
  }

  const {
    plan,
    dailyImageLimit,
    dailyImagesUsed,
    dailyImagesRemaining,
    creditBalance,
    expiresAt,
  } = entitlement;

  const usageRatio =
    dailyImageLimit > 0
      ? Math.min(1, Math.max(0, dailyImagesUsed / dailyImageLimit))
      : 1;
  const percentUsed = Math.round(usageRatio * 100);
  const isDepleted = dailyImagesRemaining === 0 && creditBalance === 0;
  const isUsingCredits = dailyImagesRemaining === 0 && creditBalance > 0;
  const isNearLimit = !isDepleted && !isUsingCredits && usageRatio >= 0.8;

  const planMeta =
    plan === "host_pass"
      ? {
          label: "HOST PASS",
          Icon: Crown,
          badgeClass: "border-primary text-primary bg-primary/10",
          headline: `Host Pass · ${dailyImagesUsed} / ${dailyImageLimit} today`,
        }
      : plan === "credits"
        ? {
            label: "CREDITS",
            Icon: Coins,
            badgeClass: "border-accent text-accent bg-accent/10",
            headline: `${dailyImagesUsed} / ${dailyImageLimit} free images today`,
          }
        : {
            label: "FREE HOST",
            Icon: Sparkles,
            badgeClass: "border-border text-foreground bg-muted/60",
            headline: `${dailyImagesUsed} / ${dailyImageLimit} free images today`,
          };

  const PlanIcon = planMeta.Icon;

  const meterColorClass = isDepleted
    ? "bg-destructive"
    : isNearLimit || isUsingCredits
      ? "bg-warning"
      : "bg-primary";

  const statusText = isDepleted
    ? "Daily limit reached (resets 00:00 UTC)"
    : isUsingCredits
      ? `Daily quota used · drawing from ${creditBalance} prepaid credits`
      : `${dailyImagesRemaining} left today · invited friends play free`;

  return (
    <section
      aria-label="Host daily image quota"
      className={cn(
        "rounded-none border-2 bg-card p-4 text-card-foreground",
        isDepleted ? "border-destructive" : "border-border",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-none border-2 px-2 py-0.5 font-display text-[10px] leading-tight tracking-wider",
              planMeta.badgeClass,
            )}
          >
            <PlanIcon
              className="h-3 w-3 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            {planMeta.label}
          </span>

          <p className="font-mono text-base font-semibold leading-none tabular-nums text-foreground">
            {planMeta.headline}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {creditBalance > 0 && (
            <span
              className="inline-flex items-center gap-1.5 rounded-none border-2 border-accent/70 bg-accent/10 px-2.5 py-0.5 text-sm font-semibold tabular-nums text-foreground"
              aria-label={`${creditBalance} prepaid image credits available`}
            >
              <Coins
                className="h-3.5 w-3.5 shrink-0 text-accent"
                strokeWidth={2}
                aria-hidden="true"
              />
              {creditBalance} {creditBalance === 1 ? "credit" : "credits"}
            </span>
          )}

          {plan === "host_pass" && expiresAt !== null && (
            <span className="text-sm tabular-nums text-muted-foreground">
              Renews {formatExpiryDate(expiresAt)}
            </span>
          )}

          {onUpgradeClick && plan !== "host_pass" && (
            <Button
              type="button"
              size="sm"
              variant="neon"
              disableAnimations
              onClick={onUpgradeClick}
              className="h-7 ps-2.5 pe-3 text-[10px] transition-[transform,border-color,background-color] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-px active:scale-[0.96] motion-reduce:transform-none motion-reduce:active:scale-100"
            >
              <Zap
                className="h-3 w-3 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              Upgrade
            </Button>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Daily host image allowance used"
        aria-valuemin={0}
        aria-valuemax={dailyImageLimit}
        aria-valuenow={Math.min(dailyImagesUsed, dailyImageLimit)}
        className="mt-3 h-2.5 w-full overflow-hidden rounded-none border-2 border-border bg-muted"
      >
        <div
          className={cn(
            "h-full w-full origin-left transition-transform duration-200 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            meterColorClass,
          )}
          style={{ transform: `scaleX(${usageRatio})` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className={cn(isDepleted && "font-semibold text-destructive")}>
          {statusText}
        </span>
        <span className="tabular-nums">{percentUsed}% daily used</span>
      </div>
    </section>
  );
}
