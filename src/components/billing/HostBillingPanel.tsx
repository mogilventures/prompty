import { useEffect, useRef, useState } from "react";
import { useTrackOnce } from "@/hooks/useAnalytics";
import { cn } from "@/lib/utils";
import { HostPassCard } from "./HostPassCard";
import { QuotaBanner } from "./QuotaBanner";

export interface QuotaBlock {
  message: string;
}

interface HostBillingPanelProps {
  surface: "dashboard" | "room" | "game_over";
  returnPath: string;
  roomId?: string;
  defaultOpen?: boolean;
  quotaBlock?: QuotaBlock | null;
  className?: string;
}

export function HostBillingPanel({
  surface,
  returnPath,
  roomId,
  defaultOpen = false,
  quotaBlock = null,
  className,
}: HostBillingPanelProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const panelRef = useRef<HTMLDivElement>(null);

  useTrackOnce("paywall_seen", { enabled: isOpen, roomId, surface });

  useEffect(() => {
    if (quotaBlock) {
      setIsOpen(true);
      panelRef.current?.scrollIntoView({ block: "start" });
    }
  }, [quotaBlock]);

  return (
    <div
      ref={panelRef}
      className={cn("scroll-mt-20 space-y-4", className)}
      data-testid="host-billing-panel"
    >
      {quotaBlock && (
        <p
          role="alert"
          className="rounded-none border-2 border-warning bg-warning/15 px-4 py-3 text-base text-foreground"
        >
          {quotaBlock.message}
        </p>
      )}
      <QuotaBanner
        isUpgradeOpen={isOpen}
        onUpgradeClick={() => setIsOpen((current) => !current)}
      />
      {isOpen && (
        <HostPassCard
          surface={surface}
          successUrl={`${window.location.origin}${returnPath}?checkout=success`}
        />
      )}
    </div>
  );
}
