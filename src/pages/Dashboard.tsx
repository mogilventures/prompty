import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Header from "@/components/layout/Header";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocation, useNavigate } from "react-router-dom";
import {
  DoorOpen,
  Grid3X3,
  LogOut,
  Plus,
  Gamepad2,
  Trophy,
  Sparkles,
  Percent,
  Users,
  Loader2,
  LucideIcon,
} from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useAuth } from "@/hooks/useAuth";
import { useAuthActions } from "@convex-dev/auth/react";
import { useCreateRoom, useJoinRoom } from "@/hooks/useRoom";
import { toast } from "sonner";
import { motion, useReducedMotion } from "framer-motion";
import CountUp from "@/components/animation/CountUp";
import { HostBillingPanel } from "@/components/billing/HostBillingPanel";
import { useCheckoutSuccessToast } from "@/hooks/useCheckoutSuccessToast";
import { hasCreateRoomIntent } from "@/lib/postLogin";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const formatPlacement = (n: number) => {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
};

const quickActions = [
  {
    icon: Plus,
    title: "Create New Room",
    description: "Start a new game",
    action: "create",
  },
  {
    icon: DoorOpen,
    title: "Join Room",
    description: "Enter a room code",
    action: "join",
  },
  {
    icon: Grid3X3,
    title: "Public Rooms",
    description: "Find an open lobby",
    action: "browse",
  },
] as const;

const Dashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading } = useAuth();
  const { signOut } = useAuthActions();
  const { handleCreateRoom } = useCreateRoom();
  const { handleJoinRoom: joinRoom } = useJoinRoom();
  const [showJoin, setShowJoin] = useState(false);
  const [showPublicRooms, setShowPublicRooms] = useState(false);
  const [joiningCode, setJoiningCode] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const reduceMotion = useReducedMotion() ?? false;

  const recentGames = useQuery(
    api.rooms.state.getUserRecentGames,
    user ? {} : "skip"
  );

  const publicRooms = useQuery(
    api.rooms.state.getPublicRooms,
    showPublicRooms ? {} : "skip"
  );

  const canonical = useMemo(
    () => `${window.location.origin}/app/dashboard`,
    []
  );

  const isCreatingRoom = useRef(false);
  const handleCreateRoomClick = useCallback(async () => {
    if (isCreatingRoom.current) return;
    isCreatingRoom.current = true;
    const result = await handleCreateRoom();
    if (result.success) return;

    isCreatingRoom.current = false;
    toast.error(result.error);
  }, [handleCreateRoom]);

  useCheckoutSuccessToast();

  const hasOpenedPendingRoom = useRef(false);
  const [isOpeningRoom, setIsOpeningRoom] = useState(false);
  const isReadyToHost = Boolean(user?.username && user.onboardingCompleted);
  const hasPendingRoom = hasCreateRoomIntent(location.state);

  useEffect(() => {
    if (!hasPendingRoom || !isReadyToHost || hasOpenedPendingRoom.current) {
      return;
    }
    hasOpenedPendingRoom.current = true;
    setIsOpeningRoom(true);
    navigate("/app/dashboard", { replace: true, state: null });
    void handleCreateRoomClick().finally(() => setIsOpeningRoom(false));
  }, [hasPendingRoom, isReadyToHost, navigate, handleCreateRoomClick]);

  const handleJoinRoomClick = async () => {
    if (!/^[A-Z0-9]{6}$/.test(roomCode)) {
      toast.error("Please enter a valid 6-character code (letters and numbers)");
      return;
    }

    const result = await joinRoom(roomCode);
    if (!result.success) {
      toast.error(result.error || "Failed to join room");
      return;
    }
    setShowJoin(false);
  };

  const handleJoinPublicRoom = async (code: string) => {
    if (joiningCode) return;
    setJoiningCode(code);
    try {
      const result = await joinRoom(code);
      if (!result.success) {
        toast.error(result.error || "Failed to join room");
        return;
      }
      setShowPublicRooms(false);
    } finally {
      setJoiningCode(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const handleQuickAction = (action: string) => {
    if (action === "create") {
      void handleCreateRoomClick();
    } else if (action === "join") {
      setShowJoin(true);
    } else if (action === "browse") {
      setShowPublicRooms(true);
    }
  };

  const gamesPlayed = user?.gamesPlayed ?? 0;
  const gamesWon = user?.gamesWon ?? 0;
  const totalScore = user?.totalScore ?? 0;
  const winRate = gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

  const isRecentLoading =
    isLoading || (Boolean(user) && recentGames === undefined);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: reduceMotion ? 0 : 0.05,
      },
    },
  };

  const itemVariants = {
    hidden: reduceMotion ? {} : { opacity: 0, y: 10 },
    visible: reduceMotion
      ? {}
      : { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } },
  };

  return (
    <>
      <Helmet>
        <title>Dashboard — Prompty</title>
        <meta
          name="description"
          content="User dashboard for Prompty. Create or join rooms, browse open public lobbies, and review your stats and recent matches."
        />
        <link rel="canonical" href={canonical} />
      </Helmet>

      <Header />
      <main className="container mx-auto pt-8 pb-12">
        <h1 className="sr-only">User Dashboard</h1>

        <motion.div
          initial="hidden"
          animate="visible"
          variants={containerVariants}
        >
          <motion.section
            className="mb-8 flex items-center justify-between gap-4"
            variants={itemVariants}
          >
            <div>
              {isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-4 w-64" />
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Welcome back</p>
                  <p className="mt-1 text-3xl font-display">
                    {user?.username || user?.displayName || "Player"}!
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="lg"
                onClick={handleSignOut}
                aria-label="Sign out"
              >
                <LogOut aria-hidden="true" />
                Sign Out
              </Button>
            </div>
          </motion.section>

          <motion.section
            aria-labelledby="quick-actions"
            className="mb-8"
            variants={itemVariants}
          >
            <h2 id="quick-actions" className="mb-3 font-display text-2xl">
              Quick Actions
            </h2>

            {isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {quickActions.map((action, index) => (
                  <QuickActionCard
                    key={action.action}
                    icon={action.icon}
                    title={action.title}
                    description={action.description}
                    onClick={() => handleQuickAction(action.action)}
                    delay={reduceMotion ? 0 : index * 0.04}
                    testId={
                      action.action === "create"
                        ? "create-room-button"
                        : action.action === "join"
                          ? "join-room-button"
                          : "public-rooms-button"
                    }
                  />
                ))}
              </div>
            )}
          </motion.section>

          <motion.section
            aria-labelledby="stats"
            className="mb-8"
            variants={itemVariants}
          >
            <h2 id="stats" className="mb-3 font-display text-2xl">
              Your Stats
            </h2>
            {isLoading ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
                <StatCard
                  icon={Gamepad2}
                  label="Games Played"
                  value={gamesPlayed}
                  delay={reduceMotion ? 0 : 0.05}
                />
                <StatCard
                  icon={Trophy}
                  label="Games Won"
                  value={gamesWon}
                  delay={reduceMotion ? 0 : 0.09}
                />
                <StatCard
                  icon={Sparkles}
                  label="Total Score"
                  value={totalScore}
                  delay={reduceMotion ? 0 : 0.13}
                />
                <StatCard
                  icon={Percent}
                  label="Win Rate"
                  value={winRate}
                  suffix="%"
                  delay={reduceMotion ? 0 : 0.17}
                />
              </div>
            )}
          </motion.section>

          <motion.section
            aria-labelledby="recent"
            className="mb-8"
            variants={itemVariants}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="recent" className="font-display text-2xl">
                Recent Games
              </h2>
              {!isRecentLoading && recentGames && recentGames.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  Last {recentGames.length}{" "}
                  {recentGames.length === 1 ? "match" : "matches"}
                </span>
              )}
            </div>

            {isRecentLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            ) : !recentGames || recentGames.length === 0 ? (
              <Card>
                <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-medium">No completed games yet</p>
                    <p className="text-sm text-muted-foreground">
                      Start a room with friends or join a public lobby to build your match history.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCreateRoomClick}
                    className="shrink-0"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create Room
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <div
                  className="divide-y divide-border"
                  data-testid="recent-games-list"
                >
                  {recentGames.map((game) => (
                    <article key={game.roomId} className="p-4">
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-medium truncate">
                              {game.roomName}
                            </h3>
                            <Badge
                              variant={
                                game.placement === 1 ? "highlight" : "secondary"
                              }
                              className="tabular-nums"
                            >
                              {formatPlacement(game.placement)} place
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground tabular-nums">
                            {new Date(game.finishedAt).toLocaleDateString(
                              undefined,
                              {
                                year: "numeric",
                                month: "short",
                                day: "2-digit",
                              }
                            )}{" "}
                            • {game.playerCount}{" "}
                            {game.playerCount === 1 ? "player" : "players"} •{" "}
                            {game.score} pts
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/play/${game.roomId}`)}
                          aria-label={`View recap for ${game.roomName}`}
                          className="shrink-0"
                        >
                          View Recap
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              </Card>
            )}
          </motion.section>

          {isReadyToHost && !hasPendingRoom && !isOpeningRoom && (
            <motion.div className="mb-4" variants={itemVariants}>
              <HostBillingPanel
                surface="dashboard"
                returnPath="/app/dashboard"
                defaultOpen={false}
              />
            </motion.div>
          )}
        </motion.div>
      </main>

      <Dialog open={showJoin} onOpenChange={setShowJoin}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Join a Room</DialogTitle>
            <DialogDescription>Enter a 6-character room code</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              aria-label="Room code"
              placeholder="Enter 6-character code"
              value={roomCode}
              maxLength={6}
              onChange={(e) =>
                setRoomCode(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6)
                )
              }
              className="min-h-12 text-center font-mono tracking-[0.15em] uppercase"
            />
            <p className="text-xs text-muted-foreground">
              Letters and numbers A-Z, 0-9. Example: ABC123
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowJoin(false)}>
              Cancel
            </Button>
            <Button onClick={handleJoinRoomClick}>Join</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showPublicRooms} onOpenChange={setShowPublicRooms}>
        <DialogContent className="sm:max-w-lg" data-testid="public-rooms-dialog">
          <DialogHeader>
            <DialogTitle>Public Rooms</DialogTitle>
            <DialogDescription>
              Join an open lobby waiting for players to start.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[55vh] overflow-y-auto space-y-3 py-1">
            {publicRooms === undefined ? (
              <div className="space-y-2.5">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : publicRooms.length === 0 ? (
              <div className="rounded-xl py-8 px-4 text-center border border-dashed border-border space-y-3">
                <Users
                  className="h-8 w-8 mx-auto text-muted-foreground/60"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-medium text-sm">
                    No open public rooms right now
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Spin up a public lobby and let others jump in.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setShowPublicRooms(false);
                    void handleCreateRoomClick();
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Public Room
                </Button>
              </div>
            ) : (
              publicRooms.map((room) => {
                const isFull = room.playerCount >= room.maxPlayers;
                const isJoining = joiningCode === room.code;
                return (
                  <div
                    key={room._id}
                    className="flex items-center justify-between gap-3 rounded-xl p-3.5 bg-secondary/60"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium truncate">{room.name}</p>
                        <code className="px-1.5 py-0.5 rounded text-xs font-mono tracking-[0.08em] bg-muted">
                          {room.code}
                        </code>
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Host: {room.hostName} • {room.playerCount}/
                        {room.maxPlayers} players
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={isFull ? "outline" : "secondary"}
                      disabled={isFull || joiningCode !== null}
                      onClick={() => handleJoinPublicRoom(room.code)}
                      className="shrink-0"
                    >
                      {isJoining ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : isFull ? (
                        "Full"
                      ) : (
                        "Join"
                      )}
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPublicRooms(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: number;
  suffix?: string;
  delay?: number;
}

function StatCard({
  icon: Icon,
  label,
  value,
  suffix = "",
  delay = 0,
}: StatCardProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.22,
        delay,
        ease: EASE_OUT,
      }}
    >
      <Card className="group relative overflow-hidden transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 bg-primary/10 flex items-center justify-center rounded-lg">
              <Icon className="h-4 w-4 text-primary transition-transform duration-200 ease-out group-hover:scale-110" aria-hidden="true" />
            </div>
          </div>
          <CardDescription>{label}</CardDescription>
          <CardTitle className="text-3xl tabular-nums">
            <CountUp key={value} end={value} delay={delay + 0.08} />
            {suffix}
          </CardTitle>
        </CardHeader>
      </Card>
    </motion.div>
  );
}

interface QuickActionCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  onClick: () => void;
  delay?: number;
  testId?: string;
}

function QuickActionCard({
  icon: Icon,
  title,
  description,
  onClick,
  delay = 0,
  testId,
}: QuickActionCardProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.22,
        delay,
        ease: EASE_OUT,
      }}
    >
      <Card className="relative transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transform-none">
        <button
          type="button"
          onClick={onClick}
          className="flex h-full w-full flex-col items-start rounded-2xl p-6 text-left transition-transform duration-150 ease-out active:scale-[0.98]"
          aria-label={title}
          data-testid={testId}
        >
          <div className="mb-3 w-12 h-12 border border-primary/30 bg-primary/5 rounded-xl flex items-center justify-center">
            <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
          </div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </button>
      </Card>
    </motion.div>
  );
}

export default Dashboard;
