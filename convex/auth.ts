import { convexAuth } from "@convex-dev/auth/server";
import { buildAuthProviders } from "./lib/authProviders";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  // Email OTP everywhere. The unverified Password provider used by E2E tests
  // is added only when the deployment sets ENABLE_E2E_PASSWORD_AUTH=true
  // (see convex/lib/authProviders.ts). Production does not set it.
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

      // All users are email users now
      const userData = {
        ...args.profile,
        email: args.profile?.email,
        lastActiveAt: Date.now(),
        onboardingCompleted: false, // All users need username setup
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