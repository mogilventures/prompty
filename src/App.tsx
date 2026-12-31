import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigationType } from "react-router-dom";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { HelmetProvider } from "react-helmet-async";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { createLazyRoute } from "@/utils/lazy";
import { resolvePostLogin } from "@/lib/postLogin";
import { Analytics } from "@vercel/analytics/react";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const Index = createLazyRoute(() => import("./pages/Index"), "homepage");
const NotFound = createLazyRoute(() => import("./pages/NotFound"), "404 page");
const Room = createLazyRoute(() => import("./pages/Room"), "room lobby");
const JoinRoom = createLazyRoute(() => import("./pages/JoinRoom"), "join room");
const Login = createLazyRoute(() => import("./pages/Login"), "login");
const Signup = createLazyRoute(() => import("./pages/Signup"), "signup");
const GameClient = createLazyRoute(() => import("./pages/GameClient"), "game");
const Dashboard = createLazyRoute(() => import("./pages/Dashboard"), "dashboard");
const RecapPage = createLazyRoute(() => import("./pages/RecapPage"), "match recap");
const EventsPage = createLazyRoute(() => import("./pages/EventsPage"), "event kits");
const TeamsPage = createLazyRoute(() => import("./pages/TeamsPage"), "corporate team events");
const TermsOfService = createLazyRoute(() => import("./pages/TermsOfService"), "terms of service");
const DisplayScreen = createLazyRoute(() => import("./pages/DisplayScreen"), "big screen");
const StreamOverlay = createLazyRoute(() => import("./pages/StreamOverlay"), "stream overlay");

const ImageGridDemo = import.meta.env.DEV ? createLazyRoute(() => import("./dev/ImageGridDemo"), "image grid demo") : null;
const InteractionsStyleGuide = import.meta.env.DEV ? createLazyRoute(() => import("./dev/InteractionsStyleGuide"), "style guide") : null;
const TestLogin = import.meta.env.DEV ? createLazyRoute(() => import("./dev/TestLogin"), "test login") : null;

const queryClient = new QueryClient();

function PostLoginRedirect() {
  const location = useLocation();
  const { to, state } = resolvePostLogin(location.state);
  return <Navigate to={to} state={state} replace />;
}

function useScrollToTopOnNavigate() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const prevPathnameRef = useRef(pathname);

  useLayoutEffect(() => {
    const pathnameChanged = pathname !== prevPathnameRef.current;
    prevPathnameRef.current = pathname;
    if (pathnameChanged && !hash && navigationType !== "POP") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [pathname, hash, navigationType]);
}

function AppRoutes() {
  useScrollToTopOnNavigate();
  const { user, isAuthenticated, isLoading } = useAuth();
  const isHostAuthenticated = isAuthenticated && user != null && !user.isAnonymous;
  const { pathname } = useLocation();
  const isBroadcastRoute = /^\/(display|overlay)\//.test(pathname);

  if (isLoading && !isBroadcastRoute) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/"
        element={isHostAuthenticated ? <Navigate to="/app/dashboard" replace /> : <Index />}
      />
      <Route path="/join" element={<JoinRoom />} />
      <Route path="/join/:code" element={<JoinRoom />} />
      <Route path="/recap/:recapId" element={<RecapPage />} />
      <Route path="/events" element={<EventsPage />} />
      <Route path="/teams" element={<TeamsPage />} />
      <Route
        path="/login"
        element={isHostAuthenticated ? <PostLoginRedirect /> : <Login />}
      />
      <Route
        path="/signup"
        element={isHostAuthenticated ? <PostLoginRedirect /> : <Signup />}
      />

      <Route path="/display/:code" element={<DisplayScreen />} />
      <Route path="/overlay/:code" element={<StreamOverlay />} />

      {import.meta.env.DEV && ImageGridDemo && (
        <Route path="/dev/image-grid-demo" element={<ImageGridDemo />} />
      )}
      {import.meta.env.DEV && InteractionsStyleGuide && (
        <Route path="/dev/interactions-guide" element={<InteractionsStyleGuide />} />
      )}
      {import.meta.env.DEV && TestLogin && (
        <Route path="/dev/test-login" element={<TestLogin />} />
      )}

      <Route path="/terms" element={<TermsOfService />} />

      <Route
        path="/app/dashboard"
        element={
          <ProtectedRoute allowGuest={false}>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/room/:roomId"
        element={
          <ProtectedRoute allowGuest={true}>
            <Room />
          </ProtectedRoute>
        }
      />
      <Route
        path="/play/:roomId"
        element={
          <ProtectedRoute allowGuest={true}>
            <GameClient />
          </ProtectedRoute>
        }
      />

      {import.meta.env.DEV && (
        <Route
          path="/debug/onboarding"
          element={
            <ProtectedRoute requireOnboarding={true}>
              <div className="min-h-screen flex items-center justify-center">
                <div className="text-center">
                  <h1 className="text-2xl font-bold mb-4">Debug Onboarding Test</h1>
                  <p className="text-muted-foreground">This should trigger onboarding for users without completed profiles</p>
                </div>
              </div>
            </ProtectedRoute>
          }
        />
      )}

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <ErrorBoundary>
    <ThemeProvider>
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <Toaster />
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
            <Analytics
              beforeSend={(event) => ({
                ...event,
                url: event.url.replace(/([?&]token=)[^&]+/, "$1redacted"),
              })}
            />
          </TooltipProvider>
        </QueryClientProvider>
      </HelmetProvider>
    </ThemeProvider>
  </ErrorBoundary>
);

export default App;
