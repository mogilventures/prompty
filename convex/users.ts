import { query, mutation, internalMutation, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const getCurrentUser = query({
  args: {},
  returns: v.union(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      email: v.optional(v.string()),
      emailVerificationTime: v.optional(v.number()),
      image: v.optional(v.string()),
      isAnonymous: v.optional(v.boolean()),
      name: v.optional(v.string()),
      username: v.optional(v.string()),
      displayName: v.optional(v.string()),
      avatarId: v.optional(v.string()), // Temporarily string-based until proper avatar storage is implemented
      lastActiveAt: v.optional(v.number()),
      onboardingCompleted: v.optional(v.boolean()),
      isNewUser: v.optional(v.boolean()),
      gamesPlayed: v.optional(v.number()),
      gamesWon: v.optional(v.number()),
      totalScore: v.optional(v.number()),
    }),
    v.null()
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    
    const user = await ctx.db.get(userId);
    return user;
  },
});

const getAuthenticatedUser = async (ctx: MutationCtx) => {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new Error("AUTHENTICATION_REQUIRED");
  }
  
  const user = await ctx.db.get(userId);
  if (!user) {
    throw new Error("USER_NOT_FOUND");
  }
  
  return { userId, user };
};

export const updateUsername = mutation({
  args: {
    username: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const { userId, user } = await getAuthenticatedUser(ctx);
      
      if (args.username.length < 3 || args.username.length > 20) {
        throw new Error("Username must be 3-20 characters");
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(args.username)) {
        throw new Error("Username can only contain letters, numbers, and underscores");
      }
      
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", args.username))
        .unique();
        
      if (existing) {
        throw new Error("Username already taken");
      }
      
      await ctx.db.patch(userId, {
        username: args.username,
        displayName: args.username,
        onboardingCompleted: true,
        isNewUser: false, // No longer a new user after onboarding
      });
      
      return null;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage === "AUTHENTICATION_REQUIRED") {
        throw new Error("Authentication required. Please refresh the page and try again.");
      }
      if (errorMessage === "USER_NOT_FOUND") {
        throw new Error("User account not found. Please refresh the page and try again.");
      }
      throw error;
    }
  },
});

export const completeOnboarding = mutation({
  args: {
    username: v.string(),
    displayName: v.optional(v.string()),
    avatarId: v.optional(v.string()), // Temporarily string-based until proper avatar storage is implemented
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const { userId, user } = await getAuthenticatedUser(ctx);
      
      if (args.username.length < 3 || args.username.length > 20) {
        throw new Error("Username must be 3-20 characters");
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(args.username)) {
        throw new Error("Username can only contain letters, numbers, and underscores");
      }
      
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", args.username))
        .unique();
        
      if (existing && existing._id !== userId) {
        throw new Error("Username already taken");
      }
      
      const displayName = args.displayName || args.username;

      const updateData: {
        username: string;
        displayName: string;
        avatarId?: string;
        onboardingCompleted: boolean;
        isNewUser: boolean;
      } = {
        username: args.username,
        displayName: displayName,
        onboardingCompleted: true,
        isNewUser: false,
      };

      if (args.avatarId) {
        updateData.avatarId = args.avatarId;
      }

      await ctx.db.patch(userId, updateData);
      
      return null;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage === "AUTHENTICATION_REQUIRED") {
        throw new Error("Authentication required. Please refresh the page and try again.");
      }
      if (errorMessage === "USER_NOT_FOUND") {
        throw new Error("User account not found. Please refresh the page and try again.");
      }
      throw error;
    }
  },
});

export const checkUsernameAvailable = query({
  args: {
    username: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", args.username))
      .unique();
    
    return !existing;
  },
});

export const migrateAvatarIds = internalMutation({
  args: {},
  returns: v.object({
    migratedCount: v.number(),
    errorCount: v.number(),
  }),
  handler: async (ctx) => {
    let migratedCount = 0;
    const errorCount = 0;
    
    try {
      const users = await ctx.db.query("users").collect();
      
      for (const user of users) {
        if (user.avatarId !== undefined && user.avatarId !== null) {
          migratedCount++;
        }
      }
      
      return { migratedCount, errorCount };
    } catch (error) {
      console.error("Migration error:", error);
      return { migratedCount, errorCount: errorCount + 1 };
    }
  },
});