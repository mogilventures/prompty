import { useCallback, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Dices,
  Gamepad2,
  Loader2,
  Pencil,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { useAuth } from "@/hooks/useAuth";
import { getAttribution } from "@/lib/analytics";
import { generateFunnyName } from "@/lib/funnyNames";
import Header from "@/components/layout/Header";
import { PixelDecoration } from "@/components/landing/PixelDecoration";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [nickname, setNickname] = useState<string>(() => generateFunnyName());
  const [editingNickname, setEditingNickname] = useState<boolean>(false);
  const [isJoining, setIsJoining] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingGuestJoin, setPendingGuestJoin] =
    useState<PendingGuestJoin | null>(null);
  const executingPendingRef = useRef<boolean>(false);
  const syncedUserNameRef = useRef<boolean>(false);

  useEffect(() => {
    if (routeCode) {
      const normalized = normalizeRoomCode(routeCode);
      setCodeInput(normalized);
      setEditingCode(normalized.length !== ROOM_CODE_LENGTH);
      setError(null);
    }
  }, [routeCode]);

  useEffect(() => {
    if (user?.displayName && !syncedUserNameRef.current) {
      syncedUserNameRef.current = true;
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

  const isSignedInHost = Boolean(
    convexAuth.isAuthenticated && user && !user.isAnonymous
  );
  const hasReadyProfile = Boolean(
    convexAuth.isAuthenticated &&
      user &&
      user.onboardingCompleted &&
      (user.displayName || user.username)
  );
  const activeDisplayName = isSignedInHost
    ? user?.displayName || user?.username || nickname
    : nickname;

  const handleShuffleNickname = () => {
    setNickname((prev) => generateFunnyName(prev));
    if (error) setError(null);
  };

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
    if (!isSignedInHost) {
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

      if (user?.isAnonymous) {
        const shouldSaveNickname =
          !hasReadyProfile || trimmedNickname !== (user.displayName ?? "");
        await completeJoin(
          normalizedCode,
          shouldSaveNickname ? trimmedNickname : undefined
        );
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
    (isSignedInHost || isNicknameValid);

  const cardMotion = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: { duration: 0.22, ease: [0.23, 1, 0.32, 1] as const },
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
          content="Jump straight into a Prompty room with 1 tap — no account required."
        />
      </Helmet>

      <Header />

      <main className="relative min-h-[calc(100dvh-3.5rem)] bg-background overflow-x-clip flex items-center justify-center px-4 py-10">
        <PixelDecoration
          shape="star"
          size="md"
          color="primary"
          floatSpeed="slow"
          className="hidden lg:block absolute top-16 left-[12%] opacity-60"
          delay={0.05}
        />
        <PixelDecoration
          shape="diamond"
          size="sm"
          color="highlight"
          floatSpeed="medium"
          className="hidden lg:block absolute top-32 right-[16%] opacity-50"
          delay={0.1}
        />
        <PixelDecoration
          shape="cross"
          size="sm"
          color="muted"
          floatSpeed="slow"
          className="hidden lg:block absolute bottom-24 left-[14%] opacity-40"
          delay={0.15}
        />

        <div className="w-full max-w-md">
          <motion.div className="flex flex-col gap-5" {...cardMotion}>
            <Card className="relative">
              <CardHeader className="text-center pb-4">
                <div className="mx-auto mb-3 w-14 h-14 bg-primary/15 rounded-full flex items-center justify-center">
                  <Gamepad2 className="w-7 h-7 text-primary" aria-hidden="true" />
                </div>
                <h1 className="font-display text-2xl leading-tight">
                  {roomExists ? preview.roomName : "Join a Party"}
                </h1>
                <CardDescription className="text-sm">
                  {roomExists
                    ? "No account needed — tap Join Party to jump right in."
                    : "Enter your host's 6-character room code to join."}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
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
                      className="min-h-12 text-center font-mono text-xl md:text-xl tracking-[0.2em] uppercase"
                      disabled={isJoining}
                      autoFocus={!hasCompleteCode}
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 pl-3.5 pr-1.5 py-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingCode(true);
                        setError(null);
                      }}
                      className="min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground shrink-0"
                      disabled={isJoining}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Change
                    </Button>
                  </div>
                )}

                <AnimatePresence initial={false} mode="wait">
                  {isPreviewLoading && (
                    <motion.div
                      key="preview-loading"
                      initial={reduceMotion ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={reduceMotion ? undefined : { opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="rounded-xl border border-border bg-secondary/40 p-3.5 space-y-2"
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
                      className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive flex items-start gap-2.5"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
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
                      className="rounded-xl border border-border bg-secondary/50 px-3.5 py-3 flex items-center justify-between gap-3"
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
                        <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <span>
                          {preview.playerCount}/{preview.maxPlayers} players
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {roomExists && !canJoinRoom && (
                  <div
                    role="status"
                    className="rounded-xl border border-border bg-muted/60 p-3.5 text-sm text-muted-foreground text-center space-y-2"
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
                      className="min-h-11"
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

                {canJoinRoom && (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {!isSignedInHost && editingNickname ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="guest-nickname" className="text-xs">
                            Your Nickname
                          </Label>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {trimmedNickname.length}/{MAX_NICKNAME_LENGTH}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            id="guest-nickname"
                            type="text"
                            placeholder="e.g. Disco Raccoon"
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
                            className="h-11 flex-1"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={handleShuffleNickname}
                            disabled={isJoining}
                            aria-label="Generate another nickname"
                            className="h-11 w-11 shrink-0"
                          >
                            <Dices className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                        <p
                          id="join-party-hint"
                          className="text-xs text-muted-foreground"
                        >
                          Shown to everyone in the lobby and voting rounds.
                        </p>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 pl-3.5 pr-1.5 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Joining as
                          </p>
                          <p
                            className="truncate font-display text-base text-foreground"
                            data-testid="join-prefilled-nickname"
                          >
                            {activeDisplayName}
                          </p>
                        </div>
                        {!isSignedInHost && (
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={handleShuffleNickname}
                              disabled={isJoining}
                              aria-label="Shuffle nickname"
                              className="h-11 w-11 text-muted-foreground hover:text-foreground"
                            >
                              <Dices className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingNickname(true)}
                              className="min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground"
                              disabled={isJoining}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit name
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    {error && (
                      <div
                        id="join-party-error"
                        role="alert"
                        className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                      >
                        {error}
                      </div>
                    )}

                    <Button
                      type="submit"
                      size="xl"
                      disabled={!canSubmit}
                      className="w-full"
                      data-testid="join-party-submit"
                    >
                      {isJoining ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                          Joining party...
                        </>
                      ) : isSignedInHost ? (
                        <>
                          Join Room
                          <ArrowRight className="h-5 w-5" aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-5 w-5" aria-hidden="true" />
                          Join Party
                        </>
                      )}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>

            <p className="text-center text-sm text-muted-foreground">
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
