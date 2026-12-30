import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import { Button } from "@/components/ui/8bit/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/8bit/input";
import { Bot, Check, Crown, Loader2, Pencil, Users, Play, Settings, UserX, LogOut, Clock, Sparkles, ShieldCheck, Wand2, X } from "lucide-react";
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
    const code = roomState?.room?.code || 'Unknown';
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
      toast.error("Cannot start game yet");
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
      <main className="container mx-auto min-h-screen px-4 py-16">
        <Header />
        <div className="pt-16 flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </main>
    );
  }

  if (!roomState) {
    return (
      <main className="container mx-auto min-h-screen px-4 py-16">
        <Helmet>
          <title>Room not found — Prompty</title>
          <meta name="description" content="The room you requested was not found." />
        </Helmet>
        <Header />
        <div className="pt-16">
          <Card className="max-w-md mx-auto p-6">
            <h1 className="font-display text-2xl mb-4">Room not found</h1>
            <p className="text-muted-foreground mb-6">This room doesn't exist or has been deleted.</p>
            <Button
              onClick={() => navigate(user?.isAnonymous ? "/" : "/app/dashboard")}
              variant="outline"
              className="w-full"
            >
              {user?.isAnonymous ? "← Back to Home" : "← Back to Dashboard"}
            </Button>
          </Card>
        </div>
      </main>
    );
  }

  const { room, players } = roomState;
  const connectedPlayers = players.filter(p => p.status === "connected");
  const canHostStart = isHost && (room.status === "waiting" || isStartStalled);
  const canManageDeck = isHost && room.status === "waiting" && !user?.isAnonymous;
  const isGuestHost = Boolean(isHost && user?.isAnonymous && !room.isSolo);
  const startLabel = isStartStalled ? "Retry Start" : "Start Game";
  const isFull = connectedPlayers.length >= room.settings.maxPlayers;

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
      <main className="container mx-auto min-h-screen px-4 pt-16 pb-28">
        <h1 className="sr-only">Room Lobby {room.code}</h1>

        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 20 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
        >
          <Card className="mb-6 relative">
            <div className="absolute top-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px -translate-y-px" aria-hidden="true" />
            <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px -translate-y-px" aria-hidden="true" />
            <div className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px translate-y-px" aria-hidden="true" />
            <div className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px translate-y-px" aria-hidden="true" />

            <CardHeader>
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <CardTitle className="text-2xl font-display [overflow-wrap:anywhere]">{room.name}</CardTitle>
                  <p className="text-xs font-mono text-muted-foreground mt-1">
                    Room Lobby · {connectedPlayers.length}/{room.settings.maxPlayers} players ready
                  </p>
                </div>

              <div className="flex flex-wrap gap-2">
                {canManageDeck && (
                  <Button
                    variant="outline"
                    onClick={() => setShowCustomDeck(true)}
                    data-testid="open-custom-deck-btn"
                  >
                    <Wand2 className="h-4 w-4 mr-2" aria-hidden="true" />
                    {room.customDeck ? "Edit Deck" : "Inside-Joke Deck"}
                  </Button>
                )}
                {isHost && (
                  <Button
                    variant="outline"
                    onClick={() => setShowSettings(true)}
                  >
                    <Settings className="h-4 w-4 mr-2" />
                    Settings
                  </Button>
                )}
                <Button
                  variant="destructive"
                  onClick={handleLeaveRoom}
                >
                  <LogOut className="h-4 w-4 mr-2" />
                  Leave
                </Button>
              </div>
            </div>
          </CardHeader>
        </Card>
        </motion.div>

        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05, ease: [0.23, 1, 0.32, 1] }}
        >
          <LobbyShareCard
            roomId={room._id}
            roomCode={room.code}
            roomName={room.name}
            hostRoomId={isHost ? room._id : undefined}
            className="mb-6"
          />
        </motion.div>

        {isHost && !user?.isAnonymous && room.status === "waiting" && (
          <HostBillingPanel
            surface="room"
            returnPath={`/room/${room._id}`}
            roomId={room._id}
            quotaBlock={quotaBlock}
            className="mb-6"
          />
        )}

        {isGuestHost && (
          <div
            className="mb-6 p-4 border-2 border-primary/50 bg-primary/10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm"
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
                  Hosting as <span className="font-medium text-foreground">{user?.displayName || GUEST_HOST_DEFAULT_NAME}</span> · Up to {GUEST_HOST_MAX_PLAYERS} players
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
                  className="h-9 w-40 text-sm"
                  disabled={isSavingGuestName}
                  autoFocus
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="neon"
                  disabled={isSavingGuestName}
                  className="active:scale-[0.96] transition-transform duration-150"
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
                  className="active:scale-[0.96] transition-transform duration-150"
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
                className="shrink-0 active:scale-[0.96] transition-transform duration-150"
                data-testid="edit-guest-host-name-btn"
              >
                <Pencil className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                Edit Name
              </Button>
            )}
          </div>
        )}

        {room.isSolo && (
          <div
            className="mb-6 p-4 border-2 border-primary/50 bg-primary/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
            role="status"
            data-testid="solo-hotswap-banner"
          >
            <div className="flex items-center gap-2.5">
              <Bot className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
              <span>
                <strong>Solo Mode with AI Gremlins:</strong> Visibly-labeled bots are ready to play now. Share the room code or QR anytime — friends who join automatically hot-swap into a bot seat!
              </span>
            </div>
          </div>
        )}

        {isFull && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-4 rounded-lg border-2 border-foreground bg-background p-3 text-sm" 
            role="status"
          >
            Room is full
          </motion.div>
        )}

        <div className="grid grid-cols-3 gap-4 mb-6">
          <Card className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Status</p>
            <Badge className="mt-1" variant={room.status === 'waiting' ? 'default' : 'secondary'}>
              {room.status}
            </Badge>
          </Card>
          <Card className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Players</p>
            <p className="text-2xl font-bold mt-1" data-testid="player-count">
              {connectedPlayers.length}/{room.settings.maxPlayers}
            </p>
          </Card>
          <Card className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Rounds</p>
            <p className="text-2xl font-bold mt-1">
              {room.settings.roundsPerGame}
            </p>
          </Card>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Players ({connectedPlayers.length}/{room.settings.maxPlayers})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              <AnimatePresence>
                {players.map((player) => (
                  <motion.div
                    key={player._id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="flex items-center justify-between p-3 rounded-lg bg-secondary"
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback className="bg-primary/10 text-foreground">
                            {player.displayName.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span
                          className={`absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-background ${
                            player.status === "connected" ? "bg-success" : "bg-muted-foreground"
                          }`}
                          aria-label={player.status === "connected" ? "connected" : "disconnected"}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="truncate font-medium">{player.displayName}</p>
                          {player.isHost && (
                            <Badge variant="secondary" className="inline-flex items-center gap-1">
                              <Crown className="h-3 w-3" /> Host
                            </Badge>
                          )}
                          {player.isBot && (
                            <Badge
                              variant="outline"
                              className="rounded-none font-mono text-[10px] uppercase inline-flex items-center gap-1 px-1.5 py-0 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                              data-testid="bot-badge"
                            >
                              <Bot className="h-3 w-3" aria-hidden="true" />
                              BOT · GREMLIN
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {player.isBot
                            ? "AI Opponent (hot-swaps if a friend joins)"
                            : player.status === "connected"
                              ? "Online"
                              : player.status === "disconnected"
                                ? "Reconnecting..."
                                : "Kicked"}
                        </p>
                      </div>
                    </div>
                    
                    {isHost && !player.isHost && player.status === "connected" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleKickPlayer(player._id)}
                        aria-label={`Kick ${player.displayName}`}
                      >
                        <UserX className="h-4 w-4" />
                      </Button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            {connectedPlayers.length < 2 && (
              <p className="mt-3 text-sm text-muted-foreground text-center">
                Waiting for more players to join...
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Game Settings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span>Time per round: {room.settings.timePerRound}s</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <span>Max players: {room.settings.maxPlayers}</span>
              </div>
              <div className="flex items-center gap-2">
                <span>Rounds: {room.settings.roundsPerGame}</span>
              </div>
              <div className="flex items-center gap-2">
                <span>Private: {room.settings.isPrivate ? "Yes" : "No"}</span>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-border space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span className="text-muted-foreground">Prompt Source:</span>
                {room.customDeck ? (
                  <>
                    <Badge variant="default" className="rounded-none font-mono text-xs">
                      Private Deck: {room.customDeck.title} ({room.customDeck.promptCount} cards)
                    </Badge>
                    {canManageDeck && (
                      <button
                        type="button"
                        onClick={() => setShowCustomDeck(true)}
                        className="text-xs font-mono text-primary hover:underline"
                      >
                        Manage
                      </button>
                    )}
                  </>
                ) : room.settings.categories && room.settings.categories.length > 0 ? (
                  room.settings.categories.map((category) => (
                    <Badge key={category} variant="secondary" className="rounded-none font-mono text-xs">
                      {getPromptPackLabel(category)}
                    </Badge>
                  ))
                ) : (
                  <Badge variant="outline" className="rounded-none font-mono text-xs">
                    All Mix (216 prompts)
                  </Badge>
                )}
                {isRoomWorkSafe(room.settings) && (
                  <Badge variant="secondary" className="rounded-none font-mono text-xs inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Work-Safe Strict
                  </Badge>
                )}
              </div>
              {canManageDeck && !room.customDeck && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-dashed border-border bg-secondary/40 px-3 py-2.5">
                  <p className="text-xs text-muted-foreground">
                    Hosting a birthday, bachelorette, or team offsite? Build a private 12-card inside-joke deck in 60 seconds.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowCustomDeck(true)}
                    className="shrink-0"
                  >
                    <Wand2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                    Build Custom Deck
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <section className="mt-8 hidden md:block">
          {canHostStart ? (
            <div className="space-y-4">
              <Button
                size="xl"
                onClick={handleGameStart}
                disabled={!canStartGame}
                variant="neon"
                aria-label={startLabel}
                className="w-full"
              >
                <Play className="mr-2 h-5 w-5" />
                {canStartGame ? startLabel : "Need at least 2 players to start"}
              </Button>
            </div>
          ) : !isHost && room.status === "waiting" ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Waiting for host to start the game</span>
            </div>
          ) : (
            <div className="text-center text-muted-foreground">
              Game is {room.status}
            </div>
          )}
        </section>
      </main>

      <div className="mobile-bottom-bar fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/90 backdrop-blur md:hidden">
        <div className="container mx-auto flex items-center gap-3 px-4 py-3">
          {canHostStart ? (
            <Button
              className="flex-1"
              size="lg"
              onClick={handleGameStart}
              disabled={!canStartGame}
              variant="neon"
              aria-label={startLabel}
            >
              <Play className="mr-2 h-4 w-4" />
              {startLabel}
            </Button>
          ) : !isHost && room.status === "waiting" ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Waiting for host...</span>
            </div>
          ) : (
            <div className="flex-1 text-center text-muted-foreground">
              Game is {room.status}
            </div>
          )}
          <Button variant="outline" size="lg" onClick={handleLeaveRoom} aria-label="Leave Room">
            <LogOut className="h-4 w-4 mr-2" />
            Leave
          </Button>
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
            enableVoiceHost: room.settings.enableVoiceHost ?? true,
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
