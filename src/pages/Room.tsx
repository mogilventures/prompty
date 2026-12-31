import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Bot,
  Check,
  Crown,
  Loader2,
  LogOut,
  Pencil,
  Play,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  UserX,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import LobbyShareCard from "@/components/room/LobbyShareCard";
import RoomSettingsDialog from "@/components/room/RoomSettingsDialog";
import CustomDeckDialog from "@/components/room/CustomDeckDialog";
import UsernameDialog from "@/components/auth/UsernameDialog";
import { useAuth } from "@/hooks/useAuth";
import { useRoom } from "@/hooks/useRoom";
import { getConvexErrorMessage } from "@/lib/errors";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  GAME_CONFIG,
  GUEST_HOST_DEFAULT_NAME,
  GUEST_HOST_MAX_PLAYERS,
  GUEST_HOST_MAX_ROUNDS,
} from "../../convex/lib/constants";
import { getPromptPackLabel } from "../../convex/lib/promptPacks";
import { isRoomWorkSafe } from "../../convex/lib/moderation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { HostBillingPanel, type QuotaBlock } from "@/components/billing/HostBillingPanel";
import { useCheckoutSuccessToast } from "@/hooks/useCheckoutSuccessToast";
import { cn } from "@/lib/utils";

const Room = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();

  const { user, isLoading: userLoading, isAuthenticated } = useAuth();
  const updateUsername = useMutation(api.users.updateUsername);
  const setupGuestProfile = useMutation(api.users.setupGuestProfile);

  const {
    roomState,
    isHost,
    canStartGame,
    handleLeaveRoom,
    handleKickPlayer,
    handleUpdateSettings,
    handleStartGame,
    isLoading: roomLoading,
  } = useRoom(roomId);

  const [showSettings, setShowSettings] = useState(false);
  const [quotaBlock, setQuotaBlock] = useState<QuotaBlock | null>(null);
  useCheckoutSuccessToast();
  const [showCustomDeck, setShowCustomDeck] = useState(false);
  const [isEditingGuestName, setIsEditingGuestName] = useState(false);
  const [guestNameDraft, setGuestNameDraft] = useState("");
  const [isSavingGuestName, setIsSavingGuestName] = useState(false);
  const [isTogglingVoice, setIsTogglingVoice] = useState(false);
  const reduceMotion = useReducedMotion();
  const [isStartStalled, setIsStartStalled] = useState(false);
  const startingSince =
    roomState?.room.status === "starting" ? roomState.room.startedAt : undefined;

  useEffect(() => {
    setIsStartStalled(false);
    if (startingSince === undefined) return;
    const retryAt = startingSince + GAME_CONFIG.STALE_START_MS + 1000;
    const timer = setTimeout(
      () => setIsStartStalled(true),
      Math.max(0, retryAt - Date.now())
    );
    return () => clearTimeout(timer);
  }, [startingSince]);

  const showUsernameDialog =
    !userLoading && isAuthenticated && user && !user.isAnonymous && !user.username;

  useEffect(() => {
    const code = roomState?.room?.code || "Unknown";
    document.title = `Room ${code} — Prompty`;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        `Room ${code} lobby. Invite friends and start the Prompty game.`
      );
    }
  }, [roomState?.room?.code]);

  const handleGameStart = async () => {
    if (!canStartGame || !roomId) {
      toast.error("Need 2+ players to start");
      return;
    }

    try {
      const result = await handleStartGame();
      if (result && result.ok === false) {
        if (user?.isAnonymous) {
          toast.error(result.error.message);
        } else {
          setQuotaBlock({ message: result.error.message });
        }
        return;
      }
      toast.success("Game started!");
      navigate(`/play/${roomId}`);
    } catch (error) {
      console.error("Failed to start game:", error);
      toast.error(getConvexErrorMessage(error, "Failed to start game"));
    }
  };

  const handleToggleVoiceHost = async () => {
    if (!roomState || !isHost || isTogglingVoice) return;
    const current = roomState.room.settings.enableVoiceHost ?? true;
    setIsTogglingVoice(true);
    try {
      await handleUpdateSettings({ enableVoiceHost: !current });
      toast.success(!current ? "Voice Host turned on" : "Voice Host muted");
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not update Voice Host."));
    } finally {
      setIsTogglingVoice(false);
    }
  };

  const handleUsernameSaved = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    try {
      await updateUsername({ username: trimmed });
    } catch (error) {
      console.error("Failed to update username:", error);
    }
  };

  const handleUsernameDialogClose = () => {
    if (user && !user.username) {
      navigate("/app/dashboard");
    }
  };

  const handleOpenGuestNameEditor = () => {
    setGuestNameDraft(user?.displayName?.trim() || GUEST_HOST_DEFAULT_NAME);
    setIsEditingGuestName(true);
  };

  const handleSaveGuestName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = guestNameDraft.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      toast.error("Display name must be between 2 and 24 characters.");
      return;
    }
    setIsSavingGuestName(true);
    try {
      await setupGuestProfile({ displayName: trimmed });
      setIsEditingGuestName(false);
      toast.success("Host name updated!");
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not update host name."));
    } finally {
      setIsSavingGuestName(false);
    }
  };

  if (userLoading || roomLoading) {
    return (
      <>
        <Header />
        <main className="container mx-auto min-h-screen px-4 py-16 flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin" />
        </main>
      </>
    );
  }

  if (!roomState) {
    return (
      <>
        <Helmet>
          <title>Room not found — Prompty</title>
          <meta name="description" content="The room you requested was not found." />
        </Helmet>
        <Header />
        <main className="container mx-auto min-h-screen px-4 py-16">
          <Card className="max-w-md mx-auto p-6">
            <h1 className="font-display text-2xl mb-4">Room not found</h1>
            <p className="text-muted-foreground mb-6">
              This room doesn&apos;t exist or has been deleted.
            </p>
            <Button
              onClick={() => navigate(user?.isAnonymous ? "/" : "/app/dashboard")}
              variant="outline"
              className="w-full"
            >
              {user?.isAnonymous ? "← Back to Home" : "← Back to Dashboard"}
            </Button>
          </Card>
        </main>
      </>
    );
  }

  const { room, players } = roomState;
  const connectedPlayers = players.filter((p) => p.status === "connected");
  const canHostStart = isHost && (room.status === "waiting" || isStartStalled);
  const canManageDeck = isHost && room.status === "waiting" && !user?.isAnonymous;
  const canCastBigScreen = isHost && !user?.isAnonymous;
  const isGuestHost = Boolean(isHost && user?.isAnonymous && !room.isSolo);
  const voiceHostEnabled = room.settings.enableVoiceHost ?? true;
  const startLabel = isStartStalled ? "Retry Start" : "Start Game";
  const startButtonText = canStartGame
    ? startLabel
    : "Need 2+ players to start";
  const isFull = connectedPlayers.length >= room.settings.maxPlayers;

  const packSummary = room.customDeck
    ? `Deck: ${room.customDeck.title}`
    : room.settings.categories && room.settings.categories.length > 0
      ? room.settings.categories.map(getPromptPackLabel).join(", ")
      : "All Mix";

  return (
    <>
      <Helmet>
        <title>Room {room.code} — Prompty</title>
        <meta
          name="description"
          content={`Room ${room.code} lobby. Invite friends and get ready to play Prompty.`}
        />
        <link rel="canonical" href={`${window.location.origin}/room/${room._id}`} />
      </Helmet>
      <Header />
      <main className="container mx-auto max-w-5xl min-h-screen px-4 pt-6 pb-28 md:pb-12 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-display [overflow-wrap:anywhere]">
              {room.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-muted-foreground tabular-nums">
              <span>{room.settings.roundsPerGame} rounds</span>
              <span aria-hidden="true">·</span>
              <span>{room.settings.timePerRound}s/round</span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[220px]">{packSummary}</span>
              {isRoomWorkSafe(room.settings) && (
                <Badge variant="secondary" className="gap-1">
                  <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" />
                  Work-Safe
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isHost && room.status === "waiting" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleToggleVoiceHost()}
                disabled={isTogglingVoice}
                aria-pressed={voiceHostEnabled}
                data-testid="toggle-voice-host-btn"
                className={cn(
                  "min-h-10",
                  voiceHostEnabled && "border-primary/50 bg-primary/10 text-foreground"
                )}
              >
                {voiceHostEnabled ? (
                  <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                )}
                Voice Host: {voiceHostEnabled ? "On" : "Off"}
              </Button>
            )}

            {canManageDeck && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCustomDeck(true)}
                data-testid="open-custom-deck-btn"
                className="min-h-10"
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                Custom Deck
              </Button>
            )}

            {isHost && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSettings(true)}
                className="min-h-10"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                Settings
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLeaveRoom}
              aria-label="Leave Room"
              className="min-h-10 text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Leave
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5">
            <LobbyShareCard
              roomId={room._id}
              roomCode={room.code}
              roomName={room.name}
              hostRoomId={canCastBigScreen ? room._id : undefined}
            />
          </div>

          <div className="lg:col-span-7 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                    Players
                  </CardTitle>
                  <Badge
                    variant="secondary"
                    className="tabular-nums font-semibold"
                    data-testid="player-count"
                  >
                    {connectedPlayers.length}/{room.settings.maxPlayers}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {isFull && (
                  <div
                    className="rounded-xl border border-warning bg-warning/15 p-3 text-sm"
                    role="status"
                  >
                    Room is full
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <AnimatePresence initial={false}>
                    {players.map((player) => (
                      <motion.div
                        key={player._id}
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/70 border border-border/60"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <Avatar className="h-9 w-9">
                              <AvatarFallback className="bg-primary/10 text-foreground font-display text-sm">
                                {player.displayName.charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background ${
                                player.status === "connected"
                                  ? "bg-success"
                                  : "bg-muted-foreground"
                              }`}
                              aria-label={
                                player.status === "connected"
                                  ? "connected"
                                  : "disconnected"
                              }
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="truncate text-sm font-medium">
                                {player.displayName}
                              </p>
                              {player.isHost && (
                                <Badge variant="secondary" className="gap-1 px-1.5 py-0 text-[11px]">
                                  <Crown className="h-3 w-3" aria-hidden="true" />
                                  Host
                                </Badge>
                              )}
                              {player.isBot && (
                                <Badge
                                  variant="outline"
                                  className="gap-1 px-1.5 py-0 text-[11px] border-warning/60 bg-warning/20 text-foreground"
                                  data-testid="bot-badge"
                                >
                                  <Bot className="h-3 w-3" aria-hidden="true" />
                                  BOT
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              {player.isBot
                                ? "Swaps out if a friend joins"
                                : player.status === "connected"
                                  ? "Ready"
                                  : player.status === "disconnected"
                                    ? "Reconnecting..."
                                    : "Removed"}
                            </p>
                          </div>
                        </div>

                        {isHost &&
                          !player.isHost &&
                          player.status === "connected" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleKickPlayer(player._id)}
                              aria-label={`Kick ${player.displayName}`}
                              className="h-9 w-9 shrink-0"
                            >
                              <UserX className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                {connectedPlayers.length < 2 && (
                  <p className="text-sm text-muted-foreground text-center pt-1">
                    Share the QR code or room code to bring friends in.
                  </p>
                )}
              </CardContent>
            </Card>

            <div className="hidden md:block">
              {canHostStart ? (
                <Button
                  size="xl"
                  onClick={() => void handleGameStart()}
                  disabled={!canStartGame}
                  aria-label={startButtonText}
                  className="w-full"
                >
                  <Play className="h-5 w-5" aria-hidden="true" />
                  {startButtonText}
                </Button>
              ) : !isHost && room.status === "waiting" ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Waiting for host to start the game</span>
                </div>
              ) : (
                <div className="text-center text-muted-foreground py-3">
                  Game is {room.status}
                </div>
              )}
            </div>
          </div>
        </div>

        {isGuestHost && (
          <div
            className="rounded-2xl p-4 border border-primary/40 bg-primary/10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm"
            role="status"
            data-testid="guest-host-trial-banner"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Sparkles className="h-5 w-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">
                  Free guest trial room ({GUEST_HOST_MAX_ROUNDS} rounds) — sign in at Game Over to host unlimited games
                </p>
                <p className="text-xs text-muted-foreground">
                  Hosting as{" "}
                  <span className="font-medium text-foreground">
                    {user?.displayName || GUEST_HOST_DEFAULT_NAME}
                  </span>{" "}
                  · Up to {GUEST_HOST_MAX_PLAYERS} players
                </p>
              </div>
            </div>

            {isEditingGuestName ? (
              <form
                onSubmit={(e) => void handleSaveGuestName(e)}
                className="flex items-center gap-2 shrink-0"
              >
                <Input
                  type="text"
                  value={guestNameDraft}
                  onChange={(e) => setGuestNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setIsEditingGuestName(false);
                    }
                  }}
                  maxLength={24}
                  minLength={2}
                  aria-label="Guest host display name"
                  className="w-40"
                  disabled={isSavingGuestName}
                  autoFocus
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSavingGuestName}
                  aria-label="Save host name"
                >
                  {isSavingGuestName ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSavingGuestName}
                  onClick={() => setIsEditingGuestName(false)}
                  aria-label="Cancel editing host name"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </form>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleOpenGuestNameEditor}
                className="shrink-0"
                data-testid="edit-guest-host-name-btn"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Name
              </Button>
            )}
          </div>
        )}

        {room.isSolo && (
          <div
            className="rounded-2xl p-4 border border-primary/40 bg-primary/10 flex items-center gap-2.5 text-sm"
            role="status"
            data-testid="solo-hotswap-banner"
          >
            <Bot className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
            <span>
              <strong>Solo Match:</strong> AI opponents are ready right away. Share the room code anytime — friends who join automatically take a seat.
            </span>
          </div>
        )}

        {isHost && !user?.isAnonymous && room.status === "waiting" && (
          <HostBillingPanel
            surface="room"
            returnPath={`/room/${room._id}`}
            roomId={room._id}
            quotaBlock={quotaBlock}
          />
        )}
      </main>

      <div className="mobile-bottom-bar fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/95 backdrop-blur md:hidden">
        <div className="container mx-auto px-4 py-3">
          {canHostStart ? (
            <Button
              className="w-full whitespace-normal"
              size="lg"
              onClick={() => void handleGameStart()}
              disabled={!canStartGame}
              aria-label={startButtonText}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {startButtonText}
            </Button>
          ) : !isHost && room.status === "waiting" ? (
            <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Waiting for host to start...</span>
            </div>
          ) : (
            <div className="py-2 text-center text-sm text-muted-foreground">
              Game is {room.status}
            </div>
          )}
        </div>
      </div>

      {showSettings && isHost && (
        <RoomSettingsDialog
          roomId={room._id}
          maxPlayersLimit={isGuestHost ? GUEST_HOST_MAX_PLAYERS : undefined}
          maxRoundsLimit={isGuestHost ? GUEST_HOST_MAX_ROUNDS : undefined}
          currentSettings={{
            maxPlayers: room.settings.maxPlayers,
            roundsPerGame: room.settings.roundsPerGame,
            timePerRound: room.settings.timePerRound,
            isPrivate: room.settings.isPrivate,
            categories: room.settings.categories ?? [],
            enableVoiceHost: voiceHostEnabled,
            workSafeStrict: room.settings.workSafeStrict ?? false,
          }}
          onClose={() => setShowSettings(false)}
          onSave={handleUpdateSettings}
        />
      )}

      {showCustomDeck && canManageDeck && (
        <CustomDeckDialog
          roomId={room._id}
          attachedDeckId={room.customDeckId}
          workSafeStrict={isRoomWorkSafe(room.settings)}
          onClose={() => setShowCustomDeck(false)}
        />
      )}

      <UsernameDialog
        open={!!showUsernameDialog}
        onSubmit={handleUsernameSaved}
        onClose={handleUsernameDialogClose}
      />
    </>
  );
};

export default Room;
