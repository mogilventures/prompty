import React, { useMemo, useState } from "react";
import { Check, Copy, Link2, QrCode, Share2 } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/8bit/card";
import { Button } from "@/components/ui/8bit/button";
import { generateQrCode, qrMatrixToSvgPath } from "@/lib/qrCode";
import { cn } from "@/lib/utils";

export interface LobbyShareCardProps {
  roomCode: string;
  roomName: string;
  className?: string;
}

function getInviteUrl(roomCode: string): string {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://app.prompty.games";
  return `${origin}/join/${roomCode}`;
}

function formatDisplayUrl(inviteUrl: string): string {
  return inviteUrl.replace(/^https?:\/\//, "");
}

export const LobbyShareCard: React.FC<LobbyShareCardProps> = ({
  roomCode,
  roomName,
  className,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const reduceMotion = useReducedMotion();

  const inviteUrl = useMemo(() => getInviteUrl(roomCode), [roomCode]);
  const displayUrl = useMemo(() => formatDisplayUrl(inviteUrl), [inviteUrl]);
  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const qrSvg = useMemo(() => {
    try {
      const qr = generateQrCode(inviteUrl, "M");
      return qrMatrixToSvgPath(qr.matrix, 4);
    } catch {
      return null;
    }
  }, [inviteUrl]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      toast.success("Room code copied!");
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Could not copy room code");
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      toast.success("Invite link copied!");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Could not copy invite link");
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: `Join ${roomName} — AI Image Party`,
        text: `Join my AI Image Party room with code ${roomCode}!`,
        url: inviteUrl,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      await handleCopyInviteLink();
    }
  };

  return (
    <Card
      className={cn("relative border-primary/50 bg-card", className)}
      data-testid="lobby-share-card"
    >
      {/* 8-bit pixel corner accents */}
      <div
        className="absolute top-0 left-0 w-1.5 h-1.5 bg-primary -translate-x-px -translate-y-px"
        aria-hidden="true"
      />
      <div
        className="absolute top-0 right-0 w-1.5 h-1.5 bg-primary translate-x-px -translate-y-px"
        aria-hidden="true"
      />
      <div
        className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-primary -translate-x-px translate-y-px"
        aria-hidden="true"
      />
      <div
        className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-primary translate-x-px translate-y-px"
        aria-hidden="true"
      />

      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          {/* High-contrast pixel QR plate */}
          {qrSvg && (
            <div className="shrink-0 flex flex-col items-center gap-2">
              <div
                className="bg-white p-2.5 border-2 border-foreground shadow-[4px_4px_0_0_hsl(var(--foreground)/0.25)]"
                data-testid="lobby-qr-code"
              >
                <svg
                  viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                  className="w-36 h-36 sm:w-40 sm:h-40 block"
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label={`QR code to join room ${roomCode}`}
                >
                  <rect
                    width={qrSvg.viewBoxSize}
                    height={qrSvg.viewBoxSize}
                    fill="#ffffff"
                  />
                  <path d={qrSvg.path} fill="#0a0a0a" />
                </svg>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                <QrCode className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                Scan to join
              </span>
            </div>
          )}

          {/* Jackbox-style join instructions & code */}
          <div className="flex-1 w-full text-center sm:text-left space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-primary font-semibold">
                Invite Players · No Account Needed
              </p>
              <p className="text-sm text-muted-foreground">
                Point any phone camera at the QR code or enter this room code at{" "}
                <span className="font-mono text-foreground break-all">{displayUrl}</span>
              </p>
            </div>

            {/* Big copyable 6-char room code */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                type="button"
                onClick={handleCopyCode}
                data-testid="room-code"
                aria-label={`Room code: ${roomCode}. Click to copy.`}
                className="relative px-5 py-3 bg-primary/10 border-2 border-primary/50 hover:border-primary hover:bg-primary/15 transition-[transform,background-color,border-color] duration-150 ease-out active:scale-[0.96] font-mono text-2xl sm:text-3xl tracking-[0.22em] font-bold text-foreground cursor-pointer select-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {roomCode}
                <AnimatePresence initial={false}>
                  {copiedCode && (
                    <motion.span
                      initial={
                        reduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.25, filter: "blur(4px)" }
                      }
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={
                        reduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.25, filter: "blur(4px)" }
                      }
                      transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                      className="absolute -top-2.5 -right-2.5 w-6 h-6 bg-success text-success-foreground border border-foreground flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>

              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={handleCopyCode}
                aria-label="Copy Code"
                className="h-12 w-12"
              >
                {copiedCode ? (
                  <Check className="h-4 w-4 text-success" strokeWidth={2.5} />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Invite link & native share buttons */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleCopyInviteLink}
                aria-label="Share Link"
                className="gap-2"
                data-testid="copy-invite-link"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-success" strokeWidth={2} />
                ) : (
                  <Link2 className="h-4 w-4" strokeWidth={2} />
                )}
                <span>{copiedLink ? "Invite Link Copied" : "Copy Invite Link"}</span>
              </Button>

              {canNativeShare && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleNativeShare}
                  className="gap-2"
                  data-testid="native-share-invite"
                >
                  <Share2 className="h-4 w-4" strokeWidth={2} />
                  <span>Share</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default LobbyShareCard;
