import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  QrCode,
  Share2,
  Tv,
  Video,
} from "lucide-react";
import { useMutation } from "convex/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JoinQrCode } from "@/components/room/JoinQrCode";
import { buildInviteUrl } from "@/lib/inviteUrl";
import { cn } from "@/lib/utils";
import { useTrackEvent } from "@/hooks/useAnalytics";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export interface LobbyShareCardProps {
  roomId: string;
  roomCode: string;
  roomName: string;
  hostRoomId?: Id<"rooms">;
  className?: string;
}

function CastBigScreenModal({
  open,
  onOpenChange,
  roomId,
  roomCode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: Id<"rooms">;
  roomCode: string;
}) {
  const ensureDisplayToken = useMutation(api.rooms.display.ensureDisplayToken);
  const [token, setToken] = useState<string>();
  const [copiedTvLink, setCopiedTvLink] = useState(false);
  const [copiedObsLink, setCopiedObsLink] = useState(false);

  useEffect(() => {
    if (!open || token) return;
    ensureDisplayToken({ roomId })
      .then(setToken)
      .catch(() => toast.error("Could not create the big screen link"));
  }, [open, token, ensureDisplayToken, roomId]);

  const linkFor = (route: "display" | "overlay") =>
    `${window.location.origin}/${route}/${roomCode}?token=${token}`;

  const handleCopyTvUrl = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(linkFor("display"));
      setCopiedTvLink(true);
      toast.success("Big Screen TV link copied!");
      window.setTimeout(() => setCopiedTvLink(false), 2000);
    } catch {
      toast.error("Could not copy the TV link");
    }
  };

  const handleCopyOverlayUrl = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(linkFor("overlay"));
      setCopiedObsLink(true);
      toast.success("OBS overlay URL copied!");
      window.setTimeout(() => setCopiedObsLink(false), 2000);
    } catch {
      toast.error("Could not copy the overlay URL");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tv className="h-5 w-5 text-primary" aria-hidden="true" />
            Cast / Big Screen
          </DialogTitle>
          <DialogDescription>
            Show prompts, artwork reveals, and voting live on a TV, projector, or livestream.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-secondary/40 p-4">
            <div className="rounded-xl bg-white p-3 shadow-sm">
              {token ? (
                <JoinQrCode
                  url={linkFor("display")}
                  label={`QR code to launch Big Screen for room ${roomCode}`}
                  className="w-40 h-40 block"
                />
              ) : (
                <div className="w-40 h-40 rounded-lg bg-muted animate-pulse" />
              )}
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Scan on a TV browser or tablet, or open it directly below.
            </p>
            <div className="flex flex-wrap justify-center gap-2 w-full">
              <Button
                type="button"
                disabled={!token}
                onClick={() => window.open(linkFor("display"), "_blank", "noopener")}
                data-testid="launch-big-screen"
                className="flex-1 min-w-[160px]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open Big Screen
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!token}
                onClick={() => void handleCopyTvUrl()}
                className="flex-1 min-w-[140px]"
              >
                {copiedTvLink ? (
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copiedTvLink ? "TV Link Copied" : "Copy TV Link"}
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Video className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                OBS Stream Overlay
              </p>
              <p className="text-xs text-muted-foreground">
                Transparent browser source for Twitch &amp; YouTube.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!token}
              onClick={() => void handleCopyOverlayUrl()}
              data-testid="copy-overlay-url"
              className="shrink-0"
            >
              {copiedObsLink ? (
                <Check className="h-4 w-4 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedObsLink ? "Copied" : "Copy URL"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const LobbyShareCard: React.FC<LobbyShareCardProps> = ({
  roomId,
  roomCode,
  roomName,
  hostRoomId,
  className,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showCastModal, setShowCastModal] = useState(false);
  const reduceMotion = useReducedMotion();

  const trackEvent = useTrackEvent();

  const { origin } = window.location;
  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const trackInvite = (channel: "code" | "link" | "native") =>
    trackEvent("invite_shared", { roomId, props: { channel } });

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      trackInvite("code");
      setCopiedCode(true);
      toast.success("Room code copied!");
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Could not copy room code");
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(
        buildInviteUrl(origin, roomCode, "invite")
      );
      trackInvite("link");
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
        title: `Join ${roomName} — Prompty`,
        text: `Join my Prompty room with code ${roomCode}!`,
        url: buildInviteUrl(origin, roomCode, "share"),
      });
      trackInvite("native");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      await handleCopyInviteLink();
    }
  };

  return (
    <>
      <Card
        className={cn("relative border-primary/50 bg-card", className)}
        data-testid="lobby-share-card"
      >
        <CardContent className="p-5">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex flex-col items-center gap-2">
              <div
                className="rounded-xl bg-white p-2.5 shadow-sm"
                data-testid="lobby-qr-code"
              >
                <JoinQrCode
                  url={buildInviteUrl(origin, roomCode, "qr")}
                  label={`QR code to join room ${roomCode}`}
                  className="w-36 h-36 sm:w-40 sm:h-40 block"
                />
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <QrCode className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                Scan QR or tap code to copy
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyCode()}
              data-testid="room-code"
              aria-label={`Copy code ${roomCode}`}
              className="group relative inline-flex items-center justify-center gap-3 rounded-xl px-5 py-3 bg-primary/10 border border-primary/50 hover:border-primary hover:bg-primary/15 transition-[transform,background-color,border-color] duration-150 ease-out active:scale-[0.96] font-mono text-2xl sm:text-3xl tracking-[0.22em] font-bold text-foreground cursor-pointer select-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span>{roomCode}</span>
              <span className="inline-flex items-center justify-center text-primary">
                {copiedCode ? (
                  <Check className="h-5 w-5 text-success" strokeWidth={2.5} aria-hidden="true" />
                ) : (
                  <Copy className="h-5 w-5 opacity-75 group-hover:opacity-100" aria-hidden="true" />
                )}
              </span>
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
                    className="rounded-full absolute -top-2.5 -right-2.5 w-6 h-6 bg-success text-success-foreground flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </motion.span>
                )}
              </AnimatePresence>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyInviteLink()}
                aria-label="Copy Invite Link"
                data-testid="copy-invite-link"
                className="flex-1 min-w-[140px]"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-success" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Link2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                )}
                <span>{copiedLink ? "Link Copied" : "Copy Invite Link"}</span>
              </Button>

              {canNativeShare && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleNativeShare()}
                  data-testid="native-share-invite"
                >
                  <Share2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Share</span>
                </Button>
              )}

              {hostRoomId && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCastModal(true)}
                  data-testid="open-cast-modal"
                  className="w-full"
                >
                  <Tv className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Cast / Big Screen</span>
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {hostRoomId && (
        <CastBigScreenModal
          open={showCastModal}
          onOpenChange={setShowCastModal}
          roomId={hostRoomId}
          roomCode={roomCode}
        />
      )}
    </>
  );
};

export default LobbyShareCard;
