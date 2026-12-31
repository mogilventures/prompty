import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { Check, Crown, Loader2, Lock, PartyPopper } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import {
  HOST_PASS_PERIOD_IMAGE_CREDITS,
  PARTY_PACK_IMAGE_CREDITS,
} from "../../../convex/lib/polarWebhook";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAttribution } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type OfferedProductKind = "credits_100" | "host_pass";

export interface HostPassCardProps {
  surface: string;
  successUrl: string;
  className?: string;
}

const OFFERS = [
  {
    kind: "credits_100",
    name: "Party Pack",
    Icon: PartyPopper,
    price: "$4.99",
    cadence: "one-time",
    games: "~7 full games",
    perks: [
      `${PARTY_PACK_IMAGE_CREDITS} images that never expire`,
      "Used only after your free daily images",
    ],
    cta: "Get Party Pack",
    isPrimary: true,
  },
  {
    kind: "host_pass",
    name: "Host Pass",
    Icon: Crown,
    price: "$9.99",
    cadence: "per month",
    games: "~17 full games a month",
    perks: [
      `${HOST_PASS_PERIOD_IMAGE_CREDITS} images every month`,
      "For regular game nights. Cancel anytime",
    ],
    cta: "Get Host Pass",
    isPrimary: false,
  },
] as const;

export function HostPassCard({
  surface,
  successUrl,
  className,
}: HostPassCardProps) {
  const entitlement = useQuery(api.billingMutations.getMyEntitlement);
  const createCheckoutSession = useAction(api.billing.createCheckoutSession);
  const [pendingProduct, setPendingProduct] =
    useState<OfferedProductKind | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  if (entitlement === null) {
    return null;
  }

  const isLoading = entitlement === undefined;
  const isAwaitingLaunch = !isLoading && !entitlement.isBillingConfigured;
  const hasHostPass = entitlement?.plan === "host_pass";
  const canCheckout =
    entitlement?.isBillingConfigured === true && pendingProduct === null;

  const handleCheckout = async (productKind: OfferedProductKind) => {
    setPendingProduct(productKind);
    setCheckoutError(null);

    try {
      const result = await createCheckoutSession({
        productKind,
        successUrl,
        surface,
        attribution: getAttribution(),
      });

      if (result.ok === false) {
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
      className={cn("space-y-4 text-left", className)}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="host-billing-heading"
            className="font-display text-xl text-foreground sm:text-2xl"
          >
            Keep the party going
          </h2>
          <p className="mt-1 text-base text-muted-foreground">
            Only the host pays. Friends you invite always play free.
          </p>
        </div>

        {isAwaitingLaunch && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning bg-warning/15 px-3 py-1 text-xs font-semibold text-foreground">
            <Lock
              className="h-3 w-3 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            Billing activates at launch
          </span>
        )}
      </div>

      {checkoutError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive bg-destructive/10 px-4 py-2.5 text-sm text-foreground"
        >
          {checkoutError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {OFFERS.map(
          ({ kind, name, Icon, price, cadence, games, perks, cta, isPrimary }) => {
            const isOwned = kind === "host_pass" && hasHostPass;
            return (
              <Card
                key={kind}
                className={cn("flex flex-col", isPrimary && "border-primary")}
              >
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Icon
                      className="h-4 w-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {name}
                  </CardTitle>
                  <p className="flex flex-wrap items-baseline gap-x-2 pt-2">
                    <span className="font-display text-3xl tabular-nums">
                      {price}
                    </span>
                    <span className="text-base text-muted-foreground">
                      {cadence}
                    </span>
                  </p>
                  <p className="text-lg font-semibold tabular-nums">
                    {games}
                  </p>
                </CardHeader>

                <CardContent className="flex-1 pb-4">
                  <ul className="space-y-2 text-base">
                    {perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-2">
                        <Check
                          className="mt-1 h-4 w-4 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>

                <CardFooter>
                  <Button
                    type="button"
                    variant={isPrimary ? "default" : "outline"}
                    disabled={!canCheckout || isOwned}
                    onClick={() => handleCheckout(kind)}
                    className="w-full"
                    data-testid={`checkout-${kind}`}
                  >
                    {pendingProduct === kind && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    {pendingProduct === kind
                      ? "Opening checkout"
                      : isOwned
                        ? "Active"
                        : cta}
                  </Button>
                </CardFooter>
              </Card>
            );
          },
        )}
      </div>

      <p className="text-sm text-muted-foreground">
        A full game is about 40 images: 8 players for 5 rounds.
        {entitlement &&
          ` Every host also gets ${entitlement.dailyImageLimit} free images a day.`}
      </p>
    </section>
  );
}
