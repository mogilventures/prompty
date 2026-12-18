import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function useAuth() {
  const { signIn, signOut } = useAuthActions();
  const token = useAuthToken();
  const user = useQuery(api.users.getCurrentUser);
  
  const isAuthenticated = !!token;
  const isLoading = token === undefined || (isAuthenticated && user === undefined);
  const isGuest = user?.isAnonymous === true;
  const needsOnboarding = Boolean(
    user &&
      (isGuest
        ? !user.onboardingCompleted || !user.displayName
        : !user.username || !user.onboardingCompleted)
  );

  return {
    user,
    signIn,
    signOut,
    isAuthenticated,
    isGuest,
    isLoading,
    isNewUser: user?.isNewUser === true,
    needsOnboarding,
  };
}