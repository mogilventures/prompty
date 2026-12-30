// @vitest-environment node
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { composeRecapOgPng } from "../generate/ogRecap";
import { buildRecapOgTextOverlaySvg } from "../lib/ogRecapMarkup";
import { getUtcDayKey } from "../lib/quota";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
) {
  return t.withIdentity({ subject: `${userId}|session` });
}

async function seedFinishedPrivateCustomRecap(
  t: ReturnType<typeof convexTest>,
  options: { withStoredPng?: boolean; winnerIsBot?: boolean } = {},
) {
  const samplePng = await sharp({
    create: {
      width: 640,
      height: 480,
      channels: 3,
      background: { r: 24, g: 180, b: 96 },
    },
  })
    .png()
    .toBuffer();

  return await t.run(async (ctx) => {
    const hostId = await ctx.db.insert("users", {
      email: "host@example.com",
      username: "og_host",
      displayName: 'Host <script>alert("x&y")</script>',
      isAnonymous: false,
      onboardingCompleted: true,
    });
    const player2Id = await ctx.db.insert("users", {
      displayName: "Chaos Gremlin",
      isAnonymous: true,
      onboardingCompleted: true,
    });

    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      code: "SEC999",
      name: 'Friday <Party> & "Chaos"',
      hostId,
      status: "finished",
      settings: {
        maxPlayers: 8,
        roundsPerGame: 3,
        timePerRound: 90,
        isPrivate: true,
        allowLateJoin: true,
        categories: ["party_classic"],
      },
      currentRound: 1,
      createdAt: now - 120_000,
      startedAt: now - 100_000,
      finishedAt: now,
    });

    const p1Id = await ctx.db.insert("players", {
      roomId,
      userId: hostId,
      status: "connected",
      isHost: true,
      isBot: false,
      score: options.winnerIsBot ? 10 : 120,
      joinedAt: now - 110_000,
      lastSeenAt: now,
    });
    const p2Id = await ctx.db.insert("players", {
      roomId,
      userId: player2Id,
      status: "connected",
      isHost: false,
      isBot: options.winnerIsBot === true,
      score: options.winnerIsBot ? 140 : 20,
      joinedAt: now - 109_000,
      lastSeenAt: now,
    });

    const cardId = await ctx.db.insert("questionCards", {
      text: "Fallback card text",
      category: "party_classic",
      isActive: true,
    });

    const roundId = await ctx.db.insert("rounds", {
      roomId,
      roundNumber: 1,
      questionCardId: cardId,
      customPromptText: "Top Secret Office Joke About Dave",
      status: "complete",
      startedAt: now - 90_000,
      endedAt: now - 10_000,
    });

    const promptId = await ctx.db.insert("prompts", {
      roundId,
      playerId: options.winnerIsBot ? p2Id : p1Id,
      text: `<img src=x onerror=alert(1)> "Raccoon CEO" & 'Tax' Collector`,
      submittedAt: now - 80_000,
    });

    let storageId: Id<"_storage"> | undefined;
    let imageUrl = "/placeholder.svg?text=fallback";
    if (options.withStoredPng !== false) {
      storageId = await ctx.storage.store(
        new Blob([new Uint8Array(samplePng)], { type: "image/png" }),
      );
      imageUrl = (await ctx.storage.getUrl(storageId)) ?? imageUrl;
    }

    const imageId = await ctx.db.insert("generatedImages", {
      promptId,
      imageUrl,
      ...(storageId ? { storageId } : {}),
      generatedAt: now - 70_000,
    });

    await ctx.db.insert("votes", {
      roundId,
      voterId: options.winnerIsBot ? p1Id : p2Id,
      imageId,
      submittedAt: now - 50_000,
    });

    const recapId = await ctx.db.insert("gameRecaps", {
      roomId,
      roomName: 'Friday <Party> & "Chaos"',
      isPrivate: true,
      isSolo: false,
      startedAt: now - 100_000,
      finishedAt: now,
      totalRounds: 3,
      roundsPlayed: 2,
      totalImagesGenerated: 4,
      promptPackCategories: ["party_classic"],
      winner: {
        displayName: options.winnerIsBot
          ? "Chaos Gremlin"
          : 'Host <script>alert("x&y")</script>',
        score: options.winnerIsBot ? 140 : 120,
        isBot: options.winnerIsBot === true,
      },
      podium: [
        {
          displayName: options.winnerIsBot
            ? "Chaos Gremlin"
            : 'Host <script>alert("x&y")</script>',
          score: options.winnerIsBot ? 140 : 120,
          rank: 1,
          isBot: options.winnerIsBot === true,
        },
        {
          displayName: options.winnerIsBot ? "Host" : "Chaos Gremlin",
          score: options.winnerIsBot ? 10 : 20,
          rank: 2,
          isBot: options.winnerIsBot !== true,
        },
      ],
      roundHighlights: [
        {
          roundNumber: 1,
          question: "Private custom prompt",
          winners: [
            {
              imageId,
              imageUrl,
              promptText: `<img src=x onerror=alert(1)> "Raccoon CEO" & 'Tax' Collector`,
              authorName: options.winnerIsBot
                ? "Chaos Gremlin"
                : 'Host <script>alert("x&y")</script>',
              authorIsBot: options.winnerIsBot === true,
              voteCount: 3,
              roundNumber: 1,
            },
          ],
        },
      ],
      createdAt: now,
    });

    return { recapId, roomId, imageId };
  });
}

describe("Issue #118: Dynamic OpenGraph recap images & HTML unfurls", () => {
  it("renders a valid 1200x630 PNG via renderRecapOgImage, escapes XML, tags bots, and never leaks private room codes or custom prompts", async () => {
    const t = convexTest(schema);
    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: true,
      winnerIsBot: true,
    });

    const recap = await t.query(api.game.getPublicGameRecap, { recapId });
    expect(recap).not.toBeNull();

    const overlaySvg = buildRecapOgTextOverlaySvg(recap!);
    expect(overlaySvg).not.toContain("<foreignObject");
    expect(overlaySvg).toContain("PROMPTY");
    expect(overlaySvg).toContain("Chaos Gremlin [BOT]");
    expect(overlaySvg).toContain("Play free at app.prompty.games");
    expect(overlaySvg).toContain("&lt;img");
    expect(overlaySvg).not.toContain("SEC999");
    expect(overlaySvg).not.toContain("Top Secret Office Joke");

    const rendered = await t.action(
      internal.generate.ogRecap.renderRecapOgImage,
      { recapId },
    );
    expect(rendered).not.toBeNull();
    expect(rendered!.contentType).toBe("image/png");

    const pngBuffer = Buffer.from(rendered!.bytes);
    expect(pngBuffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);

    const meta = await sharp(pngBuffer).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
  });

  it("handles missing recap cleanly and falls back gracefully on corrupt artwork buffers", async () => {
    const t = convexTest(schema);
    const missing = await t.action(
      internal.generate.ogRecap.renderRecapOgImage,
      { recapId: "nonexistent-recap-id" },
    );
    expect(missing).toBeNull();

    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: false,
      winnerIsBot: false,
    });
    const recap = await t.query(api.game.getPublicGameRecap, { recapId });
    expect(recap).not.toBeNull();

    const fallbackPng = await composeRecapOgPng(
      recap!,
      Buffer.from("not-a-valid-image"),
    );
    expect(fallbackPng.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    const meta = await sharp(fallbackPng).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
  });

  it("serves escaped OG HTML at GET /og/recap and PNG bytes at GET /og/recap-image without leaking private fields", async () => {
    const t = convexTest(schema);
    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: true,
      winnerIsBot: false,
    });

    const htmlRes = await t.fetch(`/og/recap?id=${encodeURIComponent(recapId)}`, {
      method: "GET",
    });
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("Content-Type")).toContain("text/html");
    const html = await htmlRes.text();

    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain(`/og/recap-image?id=${encodeURIComponent(recapId)}`);
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain(
      `property="og:url" content="https://app.prompty.games/recap/${encodeURIComponent(recapId)}"`,
    );
    expect(html).toContain('http-equiv="refresh"');
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("SEC999");
    expect(html).not.toContain("Top Secret Office Joke");

    const imgRes = await t.fetch(
      `/og/recap-image?id=${encodeURIComponent(recapId)}`,
      { method: "GET" },
    );
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get("Content-Type")).toBe("image/png");
    expect(imgRes.headers.get("Cache-Control")).toContain("s-maxage=86400");
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    expect(imgBuf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    const meta = await sharp(imgBuf).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);

    const notFoundHtmlRes = await t.fetch("/og/recap?id=missing123", {
      method: "GET",
    });
    expect(notFoundHtmlRes.status).toBe(404);
    expect(await notFoundHtmlRes.text()).toContain("noindex");

    const notFoundImgRes = await t.fetch("/og/recap-image?id=missing123", {
      method: "GET",
    });
    expect(notFoundImgRes.status).toBe(404);
  });
});

describe("Issue #119: Guest-hosted 1st multiplayer room & isolated daily quota", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("lets an anonymous guest create 1 free 3-round multiplayer room, resumes while active, enforces settings caps, and blocks 2nd room & rematch", async () => {
    const t = convexTest(schema);
    const { guestHostId, guestPlayerId } = await t.run(async (ctx) => {
      await ctx.db.insert("questionCards", {
        text: "Worst possible mascot",
        category: "party_classic",
        isActive: true,
      });
      const guestHostId = await ctx.db.insert("users", {
        isAnonymous: true,
      });
      const guestPlayerId = await ctx.db.insert("users", {
        isAnonymous: true,
        displayName: "Friend Guest",
        onboardingCompleted: true,
        isNewUser: false,
      });
      return { guestHostId, guestPlayerId };
    });

    const hostClient = asUser(t, guestHostId);
    const friendClient = asUser(t, guestPlayerId);

    const created = await hostClient.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      {
        attribution: { anonId: "guest-host-anon-1", source: "landing" },
      },
    );
    expect(created.resumed).toBe(false);
    expect(created.code).toHaveLength(6);

    const roomState = await hostClient.query(api.rooms.state.getRoomState, {
      roomId: created.roomId,
    });
    expect(roomState?.room.isGuestHosted).toBe(true);
    expect(roomState?.room.settings.roundsPerGame).toBe(3);
    expect(roomState?.room.settings.maxPlayers).toBe(8);
    expect(roomState?.players[0]?.displayName).toBe("Party Host");

    const resumed = await hostClient.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      {},
    );
    expect(resumed.resumed).toBe(true);
    expect(resumed.roomId).toBe(created.roomId);

    await expect(
      hostClient.mutation(api.rooms.settings.updateRoomSettings, {
        roomId: created.roomId,
        settings: { roundsPerGame: 4 },
      }),
    ).rejects.toThrow("Free guest rooms are capped at 3 rounds");

    await expect(
      hostClient.mutation(api.rooms.settings.updateRoomSettings, {
        roomId: created.roomId,
        settings: { maxPlayers: 9 },
      }),
    ).rejects.toThrow("Free guest rooms are capped at 8 players");

    await hostClient.mutation(api.rooms.settings.updateRoomSettings, {
      roomId: created.roomId,
      settings: { roundsPerGame: 2, maxPlayers: 6 },
    });

    await friendClient.mutation(api.rooms.join.joinRoom, {
      code: created.code,
    });

    const startResult = await hostClient.mutation(api.game.startGame, {
      roomId: created.roomId,
    });
    expect(startResult).toEqual({ ok: true });

    await t.mutation(internal.game.endGame, { roomId: created.roomId });

    await expect(
      hostClient.mutation(api.game.playAgain, { roomId: created.roomId }),
    ).rejects.toThrow(
      "Loved that round? Sign in with email to keep hosting & unlock the $4.99 Party Pack!",
    );

    await expect(
      hostClient.mutation(api.rooms.create.createGuestMultiplayerRoom, {}),
    ).rejects.toThrow(
      "Sign in with email to host more games — your first guest room is already complete!",
    );
  });

  it("isolates guest-host daily quota pool completely from authenticated free, paid, and guest-solo pools", async () => {
    vi.stubEnv("DAILY_GLOBAL_IMAGE_LIMIT", "4");
    vi.stubEnv("DAILY_PAID_GLOBAL_IMAGE_LIMIT", "10");
    vi.stubEnv("DAILY_GUEST_SOLO_IMAGE_LIMIT", "6");
    vi.stubEnv("DAILY_GUEST_HOST_IMAGE_LIMIT", "6");

    const t = convexTest(schema);
    const dayKey = getUtcDayKey(Date.now());

    const {
      guestHostId,
      guestFriendId,
      authHostId,
      authFriendId,
      paidHostId,
      paidFriendId,
    } = await t.run(async (ctx) => {
      await ctx.db.insert("questionCards", {
        text: "Prompt card",
        isActive: true,
      });
      const guestHostId = await ctx.db.insert("users", {
        isAnonymous: true,
        displayName: "Guest Host",
        onboardingCompleted: true,
      });
      const guestFriendId = await ctx.db.insert("users", {
        isAnonymous: true,
        displayName: "Guest Friend",
        onboardingCompleted: true,
      });
      const authHostId = await ctx.db.insert("users", {
        email: "free-host@example.com",
        username: "freehost",
        displayName: "Free Host",
        isAnonymous: false,
        onboardingCompleted: true,
      });
      const authFriendId = await ctx.db.insert("users", {
        isAnonymous: true,
        displayName: "Auth Friend",
        onboardingCompleted: true,
      });
      const paidHostId = await ctx.db.insert("users", {
        email: "paid-host@example.com",
        username: "paidhost",
        displayName: "Paid Host",
        isAnonymous: false,
        onboardingCompleted: true,
      });
      const paidFriendId = await ctx.db.insert("users", {
        isAnonymous: true,
        displayName: "Paid Friend",
        onboardingCompleted: true,
      });
      await ctx.db.insert("hostEntitlements", {
        userId: paidHostId,
        plan: "credits",
        creditBalance: 100,
        updatedAt: Date.now(),
      });
      return {
        guestHostId,
        guestFriendId,
        authHostId,
        authFriendId,
        paidHostId,
        paidFriendId,
      };
    });

    const guestHost = asUser(t, guestHostId);
    const guestFriend = asUser(t, guestFriendId);
    const authHost = asUser(t, authHostId);
    const authFriend = asUser(t, authFriendId);
    const paidHost = asUser(t, paidHostId);
    const paidFriend = asUser(t, paidFriendId);

    const guestRoom = await guestHost.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      { settings: { roundsPerGame: 3 } },
    );
    await guestFriend.mutation(api.rooms.join.joinRoom, {
      code: guestRoom.code,
    });

    const authRoom = await authHost.mutation(api.rooms.create.createRoom, {
      name: "Auth Free Room",
      settings: { roundsPerGame: 2 },
    });
    await authFriend.mutation(api.rooms.join.joinRoom, { code: authRoom.code });

    const paidRoom = await paidHost.mutation(api.rooms.create.createRoom, {
      name: "Paid Host Room",
      settings: { roundsPerGame: 3 },
    });
    await paidFriend.mutation(api.rooms.join.joinRoom, { code: paidRoom.code });

    const { guestRoundId, guestPromptIds } = await t.run(async (ctx) => {
      const card = await ctx.db.query("questionCards").first();
      const roundId = await ctx.db.insert("rounds", {
        roomId: guestRoom.roomId,
        roundNumber: 1,
        questionCardId: card!._id,
        status: "generating",
        startedAt: Date.now(),
      });
      const hostPlayer = await ctx.db
        .query("players")
        .withIndex("by_room_and_user", (q) =>
          q.eq("roomId", guestRoom.roomId).eq("userId", guestHostId),
        )
        .unique();
      const promptIds: Id<"prompts">[] = [];
      for (let i = 0; i < 6; i++) {
        promptIds.push(
          await ctx.db.insert("prompts", {
            roundId,
            playerId: hostPlayer!._id,
            text: `Guest prompt ${i}`,
            submittedAt: Date.now(),
          }),
        );
      }
      return { guestRoundId: roundId, guestPromptIds: promptIds };
    });

    const reservations = await t.mutation(
      internal.game.reserveGenerationSlots,
      {
        dayKey,
        hostUserId: guestHostId,
        roomId: guestRoom.roomId,
        roundId: guestRoundId,
        provider: "fal",
        model: "fal/flux-schnell",
        promptIds: guestPromptIds,
        dailyGlobalImageLimit: 4,
        dailyPaidGlobalImageLimit: 10,
        dailyHostImageLimit: 40,
        dailyGuestSoloImageLimit: 6,
        dailyGuestHostImageLimit: 6,
      },
    );
    expect(reservations.every((r) => r.allowed)).toBe(true);

    const usage = await t.query(internal.game.getQuotaUsageAndEntitlement, {
      hostUserId: authHostId,
      dayKey,
    });
    expect(usage.guestHostUsedToday).toBe(6);
    expect(usage.globalUsedToday).toBe(0);
    expect(usage.paidGlobalUsedToday).toBe(0);
    expect(usage.guestSoloUsedToday).toBe(0);

    const blockedGuestStart = await guestHost.mutation(api.game.startGame, {
      roomId: guestRoom.roomId,
    });
    expect(blockedGuestStart).toMatchObject({
      ok: false,
      error: {
        code: "QUOTA_EXCEEDED",
        reason: "guest_host_daily_limit",
        remainingImages: 0,
      },
    });

    expect(
      await authHost.mutation(api.game.startGame, { roomId: authRoom.roomId }),
    ).toEqual({ ok: true });

    expect(
      await paidHost.mutation(api.game.startGame, { roomId: paidRoom.roomId }),
    ).toEqual({ ok: true });
  });

  it("allows an anonymous guest multiplayer room to start even when the authenticated free pool is exhausted, and rejects email users on createGuestMultiplayerRoom", async () => {
    vi.stubEnv("DAILY_GLOBAL_IMAGE_LIMIT", "2");
    vi.stubEnv("DAILY_GUEST_HOST_IMAGE_LIMIT", "20");

    const t = convexTest(schema);
    const dayKey = getUtcDayKey(Date.now());

    const { emailHostId, guestHostId, guestFriendId } = await t.run(
      async (ctx) => {
        const cardId = await ctx.db.insert("questionCards", {
          text: "Prompt card",
          isActive: true,
        });
        const emailHostId = await ctx.db.insert("users", {
          email: "email-host@example.com",
          username: "emailhost",
          displayName: "Email Host",
          isAnonymous: false,
          onboardingCompleted: true,
        });
        const guestHostId = await ctx.db.insert("users", {
          isAnonymous: true,
        });
        const guestFriendId = await ctx.db.insert("users", {
          isAnonymous: true,
          displayName: "Friend Two",
          onboardingCompleted: true,
        });
        const dummyRoomId = await ctx.db.insert("rooms", {
          code: "DUM123",
          name: "Dummy",
          hostId: emailHostId,
          status: "finished",
          settings: {
            maxPlayers: 4,
            roundsPerGame: 1,
            timePerRound: 60,
            isPrivate: false,
            allowLateJoin: true,
          },
          createdAt: Date.now(),
        });
        const dummyRoundId = await ctx.db.insert("rounds", {
          roomId: dummyRoomId,
          roundNumber: 1,
          questionCardId: cardId,
          status: "complete",
          startedAt: Date.now(),
        });
        for (let i = 0; i < 2; i++) {
          await ctx.db.insert("generationLedger", {
            dayKey,
            hostUserId: emailHostId,
            roomId: dummyRoomId,
            roundId: dummyRoundId,
            provider: "fal",
            model: "fal/flux-schnell",
            estimatedCostUsd: 0.003,
            cacheHit: false,
            status: "succeeded",
            createdAt: Date.now(),
          });
        }
        return { emailHostId, guestHostId, guestFriendId };
      },
    );

    const emailHost = asUser(t, emailHostId);
    const guestHost = asUser(t, guestHostId);
    const guestFriend = asUser(t, guestFriendId);

    await expect(
      emailHost.mutation(api.rooms.create.createGuestMultiplayerRoom, {}),
    ).rejects.toThrow("Use standard room creation for signed-in accounts.");

    const guestRoom = await guestHost.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      { settings: { roundsPerGame: 3 } },
    );
    await guestFriend.mutation(api.rooms.join.joinRoom, {
      code: guestRoom.code,
    });

    expect(
      await guestHost.mutation(api.game.startGame, { roomId: guestRoom.roomId }),
    ).toEqual({ ok: true });
  });
});
