import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";
import { eventPropsValidator } from "./lib/events";
import { roastLineValidator } from "./lib/roast";

export default defineSchema({
  ...authTables,
  
  // Extended user profile
  users: defineTable({
    // Auth fields (managed by Convex Auth)
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.float64()),
    image: v.optional(v.string()),
    name: v.optional(v.string()),
    
    // Custom fields for our app
    username: v.optional(v.string()),
    displayName: v.optional(v.string()),
    avatarId: v.optional(v.string()), // Temporarily string-based until proper avatar storage is implemented
    lastActiveAt: v.optional(v.float64()),
    onboardingCompleted: v.optional(v.boolean()),
    isNewUser: v.optional(v.boolean()), // Track if user just signed up
    isAnonymous: v.optional(v.boolean()), // Track if user is anonymous
    
    // Game statistics
    gamesPlayed: v.optional(v.float64()),
    gamesWon: v.optional(v.float64()),
    totalScore: v.optional(v.float64()),
  })
    .index("by_email", ["email"])
    .index("by_username", ["username"]),

  rooms: defineTable({
    code: v.string(),
    name: v.string(),
    hostId: v.id("users"),
    status: v.union(
      v.literal("waiting"),
      v.literal("starting"),
      v.literal("playing"),
      v.literal("finished")
    ),
    settings: v.object({
      maxPlayers: v.float64(),
      roundsPerGame: v.float64(),
      timePerRound: v.float64(),
      isPrivate: v.boolean(),
      allowLateJoin: v.boolean(),
      categories: v.optional(v.array(v.string())),
      enableVoiceHost: v.optional(v.boolean()),
      workSafeStrict: v.optional(v.boolean()),
    }),
    displayToken: v.optional(v.string()),
    customDeckId: v.optional(v.id("customDecks")),
    currentRound: v.optional(v.float64()),
    currentGameId: v.optional(v.string()),
    isSolo: v.optional(v.boolean()),
    createdAt: v.float64(),
    startedAt: v.optional(v.float64()),
    finishedAt: v.optional(v.float64()),
  })
    .index("by_code", ["code"])
    .index("by_status", ["status"])
    .index("by_host", ["hostId"]),
  
  players: defineTable({
    roomId: v.id("rooms"),
    userId: v.id("users"),
    status: v.union(
      v.literal("connected"),
      v.literal("disconnected"),
      v.literal("kicked")
    ),
    isHost: v.boolean(),
    isBot: v.optional(v.boolean()),
    botPersona: v.optional(v.string()),
    score: v.float64(),
    joinedAt: v.float64(),
    lastSeenAt: v.float64(),
  })
    .index("by_room", ["roomId"])
    .index("by_user", ["userId"])
    .index("by_room_and_user", ["roomId", "userId"]),
  
  // Question cards for prompts
  questionCards: defineTable({
    text: v.string(),
    category: v.optional(v.string()),
    difficulty: v.optional(v.float64()),
    isActive: v.boolean(),
  })
    .index("by_active", ["isActive"])
    .index("by_category", ["category", "isActive"]),
  
  rounds: defineTable({
    roomId: v.id("rooms"),
    gameId: v.optional(v.string()),
    roundNumber: v.float64(),
    questionCardId: v.id("questionCards"),
    customPromptText: v.optional(v.string()),
    status: v.union(
      v.literal("prompt"),      // Players submitting prompts
      v.literal("generating"),  // AI generating images
      v.literal("voting"),      // Players voting
      v.literal("results"),     // Showing results
      v.literal("complete")     // Round finished
    ),
    startedAt: v.float64(),
    endedAt: v.optional(v.float64()),
    phaseEndTime: v.optional(v.float64()),
    // Add generation tracking
    generationStartedAt: v.optional(v.float64()),
    generationCompletedAt: v.optional(v.float64()),
    generationError: v.optional(v.string()),
    // Track scheduled phase transition for early progression
    scheduledTransitionId: v.optional(v.id("_scheduled_functions")),
    generationExpectedCount: v.optional(v.float64()),
    generationCompletedCount: v.optional(v.float64()),
    roastLines: v.optional(v.array(roastLineValidator)),
  })
    .index("by_room", ["roomId"])
    .index("by_room_and_number", ["roomId", "roundNumber"])
    .index("by_status", ["status"]),
  
  // Player prompts
  prompts: defineTable({
    roundId: v.id("rounds"),
    playerId: v.id("players"),
    text: v.string(),
    submittedAt: v.float64(),
  })
    .index("by_round", ["roundId"])
    .index("by_round_and_player", ["roundId", "playerId"]),
  
  // Generated images with Google Gemini, Fal.ai, and OpenAI support
  generatedImages: defineTable({
    promptId: v.id("prompts"),
    imageUrl: v.string(),
    storageId: v.optional(v.id("_storage")), // Convex storage ID for the WebP image
    metadata: v.optional(v.object({
      model: v.string(), // "google/gemini-2.5-flash-image", "fal/flux-schnell", "openai/dall-e-3", etc.
      provider: v.optional(v.string()),
      cacheHit: v.optional(v.boolean()),
      timestamp: v.optional(v.float64()),
      generatedAt: v.optional(v.float64()),
      
      // Google Gemini specific fields
      promptTokenCount: v.optional(v.float64()),
      candidatesTokenCount: v.optional(v.float64()),
      totalTokenCount: v.optional(v.float64()),
      
      // OpenAI / Fal specific fields
      seed: v.optional(v.float64()),
      revisedPrompt: v.optional(v.string()),
      useImageEdit: v.optional(v.boolean()),
      inference_steps: v.optional(v.float64()),
      
      // Cost tracking
      estimatedCost: v.optional(v.float64()),
      costCurrency: v.optional(v.string()),
    })),
    generatedAt: v.float64(),
    error: v.optional(v.string()),
  })
    .index("by_prompt", ["promptId"])
    .index("by_model", ["metadata.model"])
    .index("by_generation_time", ["generatedAt"]),
  
  // Votes
  votes: defineTable({
    roundId: v.id("rounds"),
    voterId: v.id("players"),
    imageId: v.id("generatedImages"),
    submittedAt: v.float64(),
  })
    .index("by_round", ["roundId"])
    .index("by_voter", ["voterId"])
    .index("by_image", ["imageId"])
    .index("by_round_and_voter", ["roundId", "voterId"]),

  // User AI generation preferences
  userSettings: defineTable({
    userId: v.id("users"),
    imageModel: v.union(
      v.literal("google/gemini-2.5-flash-image"),
      v.literal("google/gemini-3-pro-image-preview"),
      v.literal("fal/flux-schnell"),
      v.literal("openai/dall-e-3"),
      v.literal("openai/gpt-4o-vision-edit")
    ),
    createdAt: v.float64(),
    updatedAt: v.float64(),
  })
    .index("by_user", ["userId"]),

  // Image generation cache (to avoid regenerating similar prompts)
  imageCache: defineTable({
    promptHash: v.string(), // Hash of sanitized prompt + question text
    imageUrl: v.string(),
    storageId: v.id("_storage"),
    model: v.string(),
    metadata: v.optional(v.object({
      originalPrompt: v.string(),
      questionText: v.string(),
      generationCount: v.float64(), // How many times this was reused
    })),
    createdAt: v.float64(),
    expiresAt: v.float64(), // Cache expiration time
    lastUsedAt: v.float64(),
  })
    .index("by_hash", ["promptHash"])
    .index("by_expiry", ["expiresAt"])
    .index("by_model", ["model"])
    .index("by_usage", ["lastUsedAt"]),

  generationLedger: defineTable({
    dayKey: v.string(),
    hostUserId: v.id("users"),
    roomId: v.id("rooms"),
    roundId: v.id("rounds"),
    provider: v.string(),
    model: v.string(),
    estimatedCostUsd: v.number(),
    cacheHit: v.boolean(),
    isGuestSolo: v.optional(v.boolean()),
    status: v.union(
      v.literal("reserved"),
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("quota_blocked")
    ),
    isPaid: v.optional(v.boolean()),
    creditSource: v.optional(
      v.union(v.literal("host_pass"), v.literal("prepaid"))
    ),
    createdAt: v.number(),
  })
    .index("by_day_and_isPaid", ["dayKey", "isPaid"])
    .index("by_host_and_day", ["hostUserId", "dayKey"])
    .index("by_host_and_status", ["hostUserId", "status"]),

  gameRecaps: defineTable({
    roomId: v.id("rooms"),
    roomName: v.string(),
    isPrivate: v.boolean(),
    roomCode: v.optional(v.string()),
    isSolo: v.boolean(),
    startedAt: v.optional(v.float64()),
    finishedAt: v.optional(v.float64()),
    totalRounds: v.float64(),
    roundsPlayed: v.float64(),
    totalImagesGenerated: v.float64(),
    promptPackCategories: v.array(v.string()),
    sampleQuestion: v.optional(v.string()),
    winner: v.optional(
      v.object({
        displayName: v.string(),
        score: v.float64(),
        isBot: v.boolean(),
      })
    ),
    podium: v.array(
      v.object({
        displayName: v.string(),
        score: v.float64(),
        rank: v.float64(),
        isBot: v.boolean(),
      })
    ),
    roundHighlights: v.array(
      v.object({
        roundNumber: v.float64(),
        question: v.string(),
        winners: v.array(
          v.object({
            imageId: v.id("generatedImages"),
            imageUrl: v.string(),
            promptText: v.string(),
            authorName: v.string(),
            authorIsBot: v.boolean(),
            voteCount: v.float64(),
            roundNumber: v.float64(),
          })
        ),
      })
    ),
    createdAt: v.float64(),
  })
    .index("by_room", ["roomId"])
    .index("by_created_at", ["createdAt"]),

  hostEntitlements: defineTable({
    userId: v.id("users"),
    plan: v.union(
      v.literal("free"),
      v.literal("host_pass"),
      v.literal("credits")
    ),
    dailyImageLimit: v.optional(v.number()),
    creditBalance: v.number(),
    passCreditBalance: v.optional(v.number()),
    passPeriodId: v.optional(v.id("hostPassPeriods")),
    oneTimePasses: v.optional(
      v.array(
        v.object({
          orderId: v.string(),
          credits: v.number(),
          startsAt: v.number(),
          expiresAt: v.number(),
        })
      )
    ),
    polarCustomerId: v.optional(v.string()),
    polarSubscriptionId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    lastSubscriptionEventAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_polar_customer", ["polarCustomerId"])
    .index("by_polar_subscription", ["polarSubscriptionId"]),

  hostPassPeriods: defineTable({
    polarSubscriptionId: v.string(),
    periodEnd: v.optional(v.number()),
    orderId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_polar_subscription", ["polarSubscriptionId"]),

  polarOrders: defineTable({
    orderId: v.string(),
    userId: v.optional(v.id("users")),
    productKind: v.optional(
      v.union(
        v.literal("host_pass"),
        v.literal("credits_100"),
        v.literal("credits_500")
      )
    ),
    productId: v.optional(v.string()),
    polarSubscriptionId: v.optional(v.string()),
    status: v.union(
      v.literal("fulfilled"),
      v.literal("unfulfilled"),
      v.literal("partially_refunded"),
      v.literal("refunded")
    ),
    creditsGranted: v.number(),
    creditsRevoked: v.number(),
    refundedFraction: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_order_id", ["orderId"])
    .index("by_user_and_product_kind", ["userId", "productKind"])
    .index("by_status", ["status"]),

  events: defineTable({
    name: v.string(),
    anonId: v.string(),
    userId: v.optional(v.id("users")),
    roomId: v.optional(v.id("rooms")),
    gameId: v.optional(v.string()),
    source: v.optional(v.string()),
    isInternal: v.boolean(),
    props: v.optional(eventPropsValidator),
    createdAt: v.number(),
  })
    .index("by_name_and_createdAt", ["name", "createdAt"])
    .index("by_createdAt", ["createdAt"])
    .index("by_room", ["roomId"]),

  polarWebhookEvents: defineTable({
    webhookId: v.string(),
    eventType: v.string(),
    status: v.union(v.literal("processed"), v.literal("ignored")),
    processedAt: v.float64(),
  }).index("by_webhook_id", ["webhookId"]),

  customDecks: defineTable({
    ownerUserId: v.id("users"),
    roomId: v.optional(v.id("rooms")),
    title: v.string(),
    occasion: v.union(
      v.literal("bachelorette"),
      v.literal("wedding"),
      v.literal("birthday"),
      v.literal("corporate"),
      v.literal("custom")
    ),
    honoreeName: v.optional(v.string()),
    prompts: v.array(v.string()),
    createdAt: v.float64(),
  })
    .index("by_owner", ["ownerUserId"])
    .index("by_room", ["roomId"]),

  eventInquiries: defineTable({
    kind: v.union(
      v.literal("guest_of_honor"),
      v.literal("corporate_event"),
      v.literal("team_subscription"),
      v.literal("venue_partner")
    ),
    name: v.string(),
    email: v.string(),
    companyOrOccasion: v.string(),
    eventDate: v.optional(v.string()),
    groupSize: v.float64(),
    notes: v.optional(v.string()),
    createdAt: v.float64(),
  })
    .index("by_email_and_created_at", ["email", "createdAt"])
    .index("by_kind_and_created_at", ["kind", "createdAt"]),
});