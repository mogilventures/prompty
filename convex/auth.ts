import { convexAuth } from "@convex-dev/auth/server";
import { ANONYMOUS_PROVIDER_ID, buildAuthProviders } from "./lib/authProviders";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  // Email OTP for hosts and Anonymous guest auth for invited players are always on.
  // The unverified Password provider used by E2E tests is added only when the
  // deployment sets ENABLE_E2E_PASSWORD_AUTH=true (see convex/lib/authProviders.ts).
  providers: buildAuthProviders(process.env),
  callbacks: {
    async createOrUpdateUser(ctx, args) {
      if (args.existingUserId) {
        const existingUser = await ctx.db.get(args.existingUserId);
        if (existingUser) {
          await ctx.db.patch(existingUser._id, {
            lastActiveAt: Date.now(),
          });
          return existingUser._id;
        }
      }

      const isAnonymous =
        args.provider?.id === ANONYMOUS_PROVIDER_ID ||
        args.profile?.isAnonymous === true;

      if (isAnonymous) {
        return await ctx.db.insert("users", {
          isAnonymous: true,
          lastActiveAt: Date.now(),
          onboardingCompleted: false,
          isNewUser: true,
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
        });
      }

      const userData = {
        ...args.profile,
        email: args.profile?.email,
        isAnonymous: false,
        lastActiveAt: Date.now(),
        onboardingCompleted: false,
        isNewUser: true,
        gamesPlayed: 0,
        gamesWon: 0,
        totalScore: 0,
      };

      const userId = await ctx.db.insert("users", userData);
      return userId;
    },
  },
});