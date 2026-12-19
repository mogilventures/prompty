import { ReactNode, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { OnboardingWizard } from "./OnboardingWizard";

interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboarding?: boolean;
  allowGuest?: boolean;
}

export function ProtectedRoute({
  children,
  requireOnboarding = true,
  allowGuest = false,
}: ProtectedRouteProps) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();
  const [authStable, setAuthStable] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Add authentication stabilization to prevent race conditions
  useEffect(() => {
    if (isAuthenticated && user !== undefined) {
      const timer = setTimeout(() => {
        setAuthStable(true);
      }, 100);
      return () => clearTimeout(timer);
    } else {
      setAuthStable(false);
    }
  }, [isAuthenticated, user]);

  // Show full onboarding wizard only for non-guest users who haven't completed onboarding
  useEffect(() => {
    if (requireOnboarding && user && authStable) {
      const needsFullOnboarding = user.isAnonymous
        ? false
        : !user.username || !user.onboardingCompleted;
      setShowOnboarding(needsFullOnboarding);
    } else {
      setShowOnboarding(false);
    }
  }, [requireOnboarding, user, authStable]);

  // Show loading state while checking auth or stabilizing
  if (isLoading || (isAuthenticated && !authStable)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <div className="text-sm text-muted-foreground">
            {isLoading ? "Loading..." : "Setting up session..."}
          </div>
        </div>
      </div>
    );
  }

  // If not authenticated, redirect to login
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Host-only routes redirect anonymous guests to email sign-in with a friendly prompt
  if (!allowGuest && user?.isAnonymous) {
    return (
      <Navigate
        to="/login"
        state={{ from: location, guestHostPrompt: true }}
        replace
      />
    );
  }

  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
  };

  const handleOnboardingClose = () => {
    if (!user?.onboardingCompleted && requireOnboarding && !user?.isAnonymous) {
      return;
    }
    setShowOnboarding(false);
  };

  return (
    <>
      {children}
      {showOnboarding && (
        <OnboardingWizard
          open={showOnboarding}
          onComplete={handleOnboardingComplete}
          onClose={handleOnboardingClose}
        />
      )}
    </>
  );
}