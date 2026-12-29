import { useCallback, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Gamepad2,
  Loader2,
  Pencil,
  Sparkles,
  Users,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { useAuth } from "@/hooks/useAuth";
import { getAttribution } from "@/lib/analytics";
import Header from "@/components/layout/Header";
import { PixelDecoration } from "@/components/landing/PixelDecoration";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { Input } from "@/components/ui/8bit/input";
import { Label } from "@/components/ui/8bit/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

const ROOM_CODE_LENGTH = 6;
const MIN_NICKNAME_LENGTH = 2;
const MAX_NICKNAME_LENGTH = 24;

function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, ROOM_CODE_LENGTH);
}

function getFriendlyJoinError(rawError: string): string {
  if (rawError.includes("Room not found")) {
    return "Room not found. Double-check the 6-character code with your host.";
  }
  if (rawError.includes("Room is full")) {
    return "This room is full. Ask your host to bump the player limit or start another room.";
  }
  if (rawError.includes("Game already started")) {
    return "This game has already started and isn't accepting late joins.";
  }
  if (rawError.includes("Game has ended")) {
    return "This game has already ended.";
  }
  if (rawError.includes("kicked from this room")) {
    return "You were removed from this room and cannot rejoin.";
  }
  if (rawError.includes("Nickname must be")) {
    return `Nickname must be ${MIN_NICKNAME_LENGTH}–${MAX_NICKNAME_LENGTH} characters.`;
  }
  if (rawError.includes("complete onboarding")) {
    return "Finish your host profile setup on the dashboard before joining.";
  }
  return "Couldn't join the room right now. Please try again.";
}

function getStatusBadge(
  status: "waiting" | "starting" | "playing" | "finished",
  isFull: boolean,
  allowLateJoin: boolean
): { label: string; variant: "default" | "secondary" | "destructive" } {
  if (status === "finished") {
    return { label: "Ended", variant: "secondary" };
  }
  if (isFull) {
    return { label: "Room Full", variant: "destructive" };
  }
  if (status === "waiting") {
    return { label: "Lobby Open", variant: "default" };
  }
  if (allowLateJoin) {
    return { label: "In Progress · Late Join Open", variant: "secondary" };
  }
  return { label: "In Progress", variant: "secondary" };
}

interface PendingGuestJoin {
  code: string;
  displayName: string;
}

const JoinRoom = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  const { user, isLoading: authLoading } = useAuth();
  const convexAuth = useConvexAuth();
  const { signIn } = useAuthActions();

  const setupGuestProfile = useMutation(api.users.setupGuestProfile);
  const joinRoom = useMutation(api.rooms.join.joinRoom);

  const [codeInput, setCodeInput] = useState<string>(() =>
    routeCode ? normalizeRoomCode(routeCode) : ""
  );
  const [editingCode, setEditingCode] = useState<boolean>(() => !routeCode);
  const [nickname, setNickname] = useState<string>("");
  const [editingNickname, setEditingNickname] = useState<boolean>(false);
  const [isJoining, setIsJoining] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingGuestJoin, setPendingGuestJoin] =
    useState<PendingGuestJoin | null>(null);
  const executingPendingRef = useRef<boolean>(false);
  const initializedNicknameRef = useRef<boolean>(false);

  // Sync URL param changes (e.g. navigating from /join to /join/ABCDEF)
  useEffect(() => {
    if (routeCode) {
      const normalized = normalizeRoomCode(routeCode);
      setCodeInput(normalized);
      setEditingCode(normalized.length !== ROOM_CODE_LENGTH);
      setError(null);
    }
  }, [routeCode]);

  // Prefill nickname once from existing profile without overriding user edits
  useEffect(() => {
    if (user?.displayName && !initializedNicknameRef.current) {
      initializedNicknameRef.current = true;
      setNickname(user.displayName);
    }
  }, [user?.displayName]);

  const normalizedCode = normalizeRoomCode(codeInput);
  const hasCompleteCode = normalizedCode.length === ROOM_CODE_LENGTH;

  const preview = useQuery(
    api.rooms.join.getRoomPreviewByCode,
    hasCompleteCode ? { code: normalizedCode } : "skip"
  );

  const isPreviewLoading = hasCompleteCode && preview === undefined;
  const roomExists = preview?.exists === true;
  const isEnded = roomExists && preview.status === "finished";
  const isLockedInProgress =
    roomExists && preview.status !== "waiting" && !preview.allowLateJoin;
  const isFull = roomExists && preview.isFull;
  const canJoinRoom = roomExists && !isEnded && !isLockedInProgress && !isFull;

  const hasReadyProfile = Boolean(
    convexAuth.isAuthenticated &&
      user &&
      user.onboardingCompleted &&
      (user.displayName || user.username)
  );
  const needsNicknameInput = !hasReadyProfile || editingNickname;

  const completeJoin = useCallback(
    async (targetCode: string, guestNickname?: string) => {
      try {
        if (guestNickname !== undefined) {
          await setupGuestProfile({ displayName: guestNickname });
        }
        const result = await joinRoom({
          code: targetCode,
          attribution: getAttribution(),
        });
        if (result.success && result.roomId) {
          toast.success("Welcome to the party!");
          navigate(`/room/${result.roomId}`, { replace: true });
          return;
        }
        setError("Couldn't join the room. Please try again.");
      } catch (joinError: unknown) {
        const message =
          joinError instanceof Error ? joinError.message : "Unknown error";
        setError(getFriendlyJoinError(message));
      } finally {
        setIsJoining(false);
        executingPendingRef.current = false;
      }
    },
    [setupGuestProfile, joinRoom, navigate]
  );

  // Wait for Convex WebSocket authentication to finish after signIn("anonymous")
  // before invoking authenticated mutations.
  useEffect(() => {
    if (
      !pendingGuestJoin ||
      !convexAuth.isAuthenticated ||
      !user ||
      executingPendingRef.current
    ) {
      return;
    }

    executingPendingRef.current = true;
    const { code, displayName } = pendingGuestJoin;
    setPendingGuestJoin(null);
    void completeJoin(code, displayName);
  }, [pendingGuestJoin, convexAuth.isAuthenticated, user, completeJoin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!hasCompleteCode) {
      setError(`Enter a ${ROOM_CODE_LENGTH}-character room code first.`);
      return;
    }

    if (!canJoinRoom) {
      return;
    }

    const trimmedNickname = nickname.trim();
    if (needsNicknameInput) {
      if (
        trimmedNickname.length < MIN_NICKNAME_LENGTH ||
        trimmedNickname.length > MAX_NICKNAME_LENGTH
      ) {
        setError(
          `Pick a nickname between ${MIN_NICKNAME_LENGTH} and ${MAX_NICKNAME_LENGTH} characters.`
        );
        return;
      }
    }

    setIsJoining(true);

    try {
      if (!convexAuth.isAuthenticated) {
        setPendingGuestJoin({
          code: normalizedCode,
          displayName: trimmedNickname,
        });
        await signIn("anonymous");
        return;
      }

      if (user?.isAnonymous && needsNicknameInput) {
        await completeJoin(normalizedCode, trimmedNickname);
        return;
      }

      if (user && !user.isAnonymous && !user.onboardingCompleted) {
        setError("Finish your host profile setup before joining.");
        setIsJoining(false);
        return;
      }

      await completeJoin(normalizedCode);
    } catch (authError: unknown) {
      setPendingGuestJoin(null);
      executingPendingRef.current = false;
      const message =
        authError instanceof Error ? authError.message : "Unknown error";
      setError(getFriendlyJoinError(message));
      setIsJoining(false);
    }
  };

  const trimmedNickname = nickname.trim();
  const isNicknameValid =
    trimmedNickname.length >= MIN_NICKNAME_LENGTH &&
    trimmedNickname.length <= MAX_NICKNAME_LENGTH;

  const canSubmit =
    !isJoining &&
    !authLoading &&
    canJoinRoom &&
    (!needsNicknameInput || isNicknameValid);

  const cardMotion = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: { duration: 0.25, ease: [0.23, 1, 0.32, 1] as const },
      };

  const pageTitle =
    roomExists && preview.roomName
      ? `Join ${preview.roomName} | Prompty`
      : hasCompleteCode
        ? `Join Room ${normalizedCode} | Prompty`
        : "Join a Party | Prompty";

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        <meta
          name="description"
          content="Jump straight into a Prompty room with just a nickname — no account required."
        />
      </Helmet>

      <Header />

      <main className="relative min-h-[calc(100vh-3.5rem)] bg-gradient-to-b from-hero-start to-hero-end overflow-hidden flex items-center justify-center px-4 py-12">
        <PixelDecoration
          shape="star"
          size="md"
          color="primary"
          floatSpeed="slow"
          className="absolute top-16 left-[12%] opacity-60 pointer-events-none"
          delay={0.15}
        />
        <PixelDecoration
          shape="diamond"
          size="sm"
          color="accent"
          floatSpeed="medium"
          className="absolute top-32 right-[16%] opacity-50 pointer-events-none"
          delay={0.35}
        />
        <PixelDecoration
          shape="cross"
          size="sm"
          color="muted"
          floatSpeed="slow"
          className="absolute bottom-24 left-[14%] opacity-40 pointer-events-none"
          delay={0.5}
        />

        <div className="w-full max-w-md">
          <motion.div className="flex flex-col gap-5" {...cardMotion}>
            <Card className="relative">
              {/* 8-bit corner pixel ticks */}
              <div
                className="absolute top-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px -translate-y-px"
                aria-hidden="true"
              />
              <div
                className="absolute top-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px -translate-y-px"
                aria-hidden="true"
              />
              <div
                className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px -translate-y-px"
                aria-hidden="true"
              />
              <div
                className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px -translate-y-px"
                aria-hidden="true"
              />

              <CardHeader className="text-center pb-4">
                <div className="mx-auto mb-3 w-14 h-14 bg-gradient-to-br from-primary/20 to-primary/40 rounded-full flex items-center justify-center">
                  <Gamepad2 className="w-7 h-7 text-primary" />
                </div>
                <CardTitle className="text-xl font-display">
                  {roomExists ? preview.roomName : "Join a Party"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {roomExists
                    ? "No account needed — pick a nickname and jump in."
                    : "Enter your host's 6-character room code to join."}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Room code bar or inline room code input */}
                {editingCode || !hasCompleteCode ? (
                  <div className="space-y-2">
                    <Label htmlFor="join-room-code" className="text-xs">
                      Room Code
                    </Label>
                    <Input
                      id="join-room-code"
                      aria-label="Room code"
                      placeholder="ABCDEF"
                      value={codeInput}
                      maxLength={ROOM_CODE_LENGTH}
                      onChange={(e) => {
                        const next = normalizeRoomCode(e.target.value);
                        setCodeInput(next);
                        if (error) setError(null);
                        if (next.length === ROOM_CODE_LENGTH) {
                          setEditingCode(false);
                          if (next !== routeCode?.toUpperCase()) {
                            navigate(`/join/${next}`, { replace: true });
                          }
                        }
                      }}
                      className="h-12 text-center font-mono text-xl tracking-[0.2em] uppercase"
                      disabled={isJoining}
                      autoFocus={!hasCompleteCode}
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-md border-2 border-primary/25 bg-primary/5 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Room
                      </span>
                      <span
                        className="font-mono text-base font-bold tracking-[0.16em] text-foreground tabular-nums"
                        data-testid="join-room-code-display"
                      >
                        {normalizedCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCode(true);
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors duration-150"
                      disabled={isJoining}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Change
                    </button>
                  </div>
                )}

                {/* Live lobby preview */}
                <AnimatePresence initial={false} mode="wait">
                  {isPreviewLoading && (
                    <motion.div
                      key="preview-loading"
                      initial={reduceMotion ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={reduceMotion ? undefined : { opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="rounded-md border border-border bg-secondary/40 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <Skeleton className="h-5 w-24" />
                        <Skeleton className="h-5 w-20" />
                      </div>
                    </motion.div>
                  )}

                  {hasCompleteCode && preview && !preview.exists && (
                    <motion.div
                      key="preview-not-found"
                      role="alert"
                      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive flex items-start gap-2.5"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-medium">Room not found</p>
                        <p className="text-xs text-destructive/90">
                          Double-check the 6-character code with your host and try
                          again.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {roomExists && (
                    <motion.div
                      key="preview-found"
                      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="rounded-md border border-border bg-secondary/50 px-3.5 py-3 flex items-center justify-between gap-3"
                      aria-live="polite"
                    >
                      {(() => {
                        const badge = getStatusBadge(
                          preview.status,
                          preview.isFull,
                          preview.allowLateJoin
                        );
                        return (
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        );
                      })()}
                      <div className="flex items-center gap-1.5 text-sm font-medium text-foreground tabular-nums">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span>
                          {preview.playerCount}/{preview.maxPlayers} players
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Unavailable room notice */}
                {roomExists && !canJoinRoom && (
                  <div
                    role="status"
                    className="rounded-md border border-border bg-muted/60 p-3.5 text-sm text-muted-foreground text-center space-y-2"
                  >
                    <p>
                      {isEnded
                        ? "This game has already wrapped up."
                        : isFull
                          ? "This room is currently full."
                          : "This game is already in progress and isn't taking late joins."}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCodeInput("");
                        setEditingCode(true);
                        navigate("/join", { replace: true });
                      }}
                    >
                      Try another room code
                    </Button>
                  </div>
                )}

                {/* Join form */}
                {canJoinRoom && (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {needsNicknameInput ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="guest-nickname" className="text-xs">
                            Your Nickname
                          </Label>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {trimmedNickname.length}/{MAX_NICKNAME_LENGTH}
                          </span>
                        </div>
                        <Input
                          id="guest-nickname"
                          type="text"
                          placeholder="e.g. PixelWizard"
                          value={nickname}
                          onChange={(e) => {
                            setNickname(
                              e.target.value.slice(0, MAX_NICKNAME_LENGTH)
                            );
                            if (error) setError(null);
                          }}
                          maxLength={MAX_NICKNAME_LENGTH}
                          autoComplete="nickname"
                          autoFocus
                          disabled={isJoining}
                          aria-invalid={Boolean(error)}
                          aria-describedby={
                            error ? "join-party-error" : "join-party-hint"
                          }
                          className="h-11"
                        />
                        <p
                          id="join-party-hint"
                          className="text-xs text-muted-foreground"
                        >
                          Shown to everyone in the lobby and voting rounds.
                        </p>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between rounded-md border border-border bg-background/60 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Joining as
                          </p>
                          <p className="truncate font-medium text-foreground">
                            {user?.displayName || user?.username}
                          </p>
                        </div>
                        {user?.isAnonymous && (
                          <button
                            type="button"
                            onClick={() => setEditingNickname(true)}
                            className="text-xs text-muted-foreground hover:text-foreground transition-colors duration-150 underline underline-offset-4"
                            disabled={isJoining}
                          >
                            Change
                          </button>
                        )}
                      </div>
                    )}

                    {error && (
                      <div
                        id="join-party-error"
                        role="alert"
                        className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                      >
                        {error}
                      </div>
                    )}

                    <Button
                      type="submit"
                      size="lg"
                      variant="neon"
                      disabled={!canSubmit}
                      className="w-full active:scale-[0.96] transition-transform duration-150 ease-out"
                    >
                      {isJoining ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Joining party...
                        </>
                      ) : hasReadyProfile && !editingNickname ? (
                        <>
                          Join Room
                          <ArrowRight className="h-4 w-4" />
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          Join Party
                        </>
                      )}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>

            <p className="text-center text-xs text-muted-foreground">
              Want to host a room?{" "}
              <Link
                to="/login"
                state={{ guestHostPrompt: true }}
                className="underline underline-offset-4 hover:text-primary transition-colors duration-150"
              >
                Sign in with email
              </Link>
            </p>
          </motion.div>
        </div>
      </main>
    </>
  );
};

export default JoinRoom;
