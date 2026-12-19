import { query, mutation, internalMutation, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

// Get current authenticated user using Convex Auth pattern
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
    // Use getAuthUserId for consistent authentication - works for both authenticated and anonymous users
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    
    // Get the user from the database directly by userId
    const user = await ctx.db.get(userId);
    return user;
  },
});

// Helper function for reliable user authentication with better error handling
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

// Update username (onboarding step) with enhanced error handling
export const updateUsername = mutation({
  args: {
    username: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const { userId, user } = await getAuthenticatedUser(ctx);

      if (user.isAnonymous === true) {
        throw new Error("Guest accounts cannot set a host username. Please sign in with email.");
      }
      
      // Validate username format
      if (args.username.length < 3 || args.username.length > 20) {
        throw new Error("Username must be 3-20 characters");
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(args.username)) {
        throw new Error("Username can only contain letters, numbers, and underscores");
      }
      
      // Check if username is already taken
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", args.username))
        .unique();
        
      if (existing) {
        throw new Error("Username already taken");
      }
      
      // Update user profile
      await ctx.db.patch(userId, {
        username: args.username,
        displayName: args.username,
        onboardingCompleted: true,
        isNewUser: false, // No longer a new user after onboarding
      });
      
      return null;
    } catch (error: unknown) {
      // Convert internal errors to user-friendly messages
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage === "AUTHENTICATION_REQUIRED") {
        throw new Error("Authentication required. Please refresh the page and try again.");
      }
      if (errorMessage === "USER_NOT_FOUND") {
        throw new Error("User account not found. Please refresh the page and try again.");
      }
      // Re-throw other errors as-is
      throw error;
    }
  },
});

// Complete onboarding with all user details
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

      if (user.isAnonymous === true) {
        throw new Error("Guest accounts cannot complete host onboarding. Please sign in with email.");
      }
      
      // Validate username format
      if (args.username.length < 3 || args.username.length > 20) {
        throw new Error("Username must be 3-20 characters");
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(args.username)) {
        throw new Error("Username can only contain letters, numbers, and underscores");
      }
      
      // Check if username is already taken
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", args.username))
        .unique();
        
      if (existing && existing._id !== userId) {
        throw new Error("Username already taken");
      }
      
      // Use provided display name or fallback to username
      const displayName = args.displayName || args.username;

      // Complete onboarding with all details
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

      // Only include avatarId if it's provided
      if (args.avatarId) {
        updateData.avatarId = args.avatarId;
      }

      await ctx.db.patch(userId, updateData);
      
      return null;
    } catch (error: unknown) {
      // Convert internal errors to user-friendly messages
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage === "AUTHENTICATION_REQUIRED") {
        throw new Error("Authentication required. Please refresh the page and try again.");
      }
      if (errorMessage === "USER_NOT_FOUND") {
        throw new Error("User account not found. Please refresh the page and try again.");
      }
      // Re-throw other errors as-is
      throw error;
    }
  },
});

// Set up a guest profile with a nickname (no email or username required)
export const setupGuestProfile = mutation({
  args: {
    displayName: v.string(),
  },
  returns: v.object({
    displayName: v.string(),
  }),
  handler: async (ctx, args) => {
    try {
      const { userId, user } = await getAuthenticatedUser(ctx);

      // Fail closed: legacy email accounts may have isAnonymous undefined, so
      // require an explicit anonymous account without an email address.
      if (user.isAnonymous !== true || Boolean(user.email)) {
        throw new Error("Only guest accounts can use guest profile setup");
      }

      const trimmedDisplayName = args.displayName.trim();
      if (trimmedDisplayName.length < 2 || trimmedDisplayName.length > 24) {
        throw new Error("Nickname must be between 2 and 24 characters");
      }

      await ctx.db.patch(userId, {
        displayName: trimmedDisplayName,
        onboardingCompleted: true,
        isAnonymous: true,
        isNewUser: false,
        lastActiveAt: Date.now(),
      });

      return { displayName: trimmedDisplayName };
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

// Check if username is available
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

// Migration function to fix existing users with invalid avatarId
// This function should be called once to clean up existing data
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
      // Get all users to check for invalid avatarId values
      const users = await ctx.db.query("users").collect();
      
      for (const user of users) {
        // If avatarId exists but is not a valid string format for our current system
        // This handles the case where avatarId might be in an invalid state
        if (user.avatarId !== undefined && user.avatarId !== null) {
          // For now, we'll keep any existing string values as they are valid
          // In the future, this could be expanded to validate against known avatar IDs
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