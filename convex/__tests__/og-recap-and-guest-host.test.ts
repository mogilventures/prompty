// @vitest-environment node
import { execFileSync } from "node:child_process";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { composeRecapOgImage } from "../generate/ogRecap";
import {
  buildFallbackArtworkSvg,
  buildRecapOgTextLayout,
  buildRecapOgTextOverlaySvg,
  OG_RIGHT_COLUMN_WIDTH,
} from "../lib/ogRecapMarkup";
import {
  foldTextToGlyphAscii,
  measureVectorTextWidth,
  stripControlChars,
  wrapVectorTextLines,
} from "../lib/pixelFont";
import { getUtcDayKey } from "../lib/quota";

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

async function createHighEntropyArtworkBuffer(
  width = 1024,
  height = 1024,
): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  let state = 0x12345678;
  for (let i = 0; i < raw.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    raw[i] = (state >>> 24) & 0xff;
  }
  return await sharp(raw, {
    raw: { width, height, channels: 3 },
  })
    .jpeg({ quality: 92 })
    .toBuffer();
}

function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
) {
  return t.withIdentity({ subject: `${userId}|session` });
}

async function seedFinishedPrivateCustomRecap(
  t: ReturnType<typeof convexTest>,
  options: {
    withStoredPng?: boolean;
    winnerIsBot?: boolean;
    externalImageUrl?: string;
    promptTextOverride?: string;
  } = {},
) {
  const sampleArtwork = await createHighEntropyArtworkBuffer(1024, 1024);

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

    const promptText =
      options.promptTextOverride ??
      `<img src=x onerror=alert(1)> "Raccoon CEO" & 'Tax' Collector`;
    const promptId = await ctx.db.insert("prompts", {
      roundId,
      playerId: options.winnerIsBot ? p2Id : p1Id,
      text: promptText,
      submittedAt: now - 80_000,
    });

    let storageId: Id<"_storage"> | undefined;
    let imageUrl = options.externalImageUrl ?? "/placeholder.svg?text=fallback";
    if (options.withStoredPng !== false) {
      storageId = await ctx.storage.store(
        new Blob([new Uint8Array(sampleArtwork)], { type: "image/jpeg" }),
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
              promptText,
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
  it("renders a fontless vector-path 1200x630 JPEG (<300KB on 1024x1024 high-entropy artwork), tags bots, and never leaks private fields", async () => {
    const t = convexTest(schema);
    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: true,
      winnerIsBot: true,
    });

    const recap = await t.query(api.game.getPublicGameRecap, { recapId });
    expect(recap).not.toBeNull();

    const layout = buildRecapOgTextLayout(recap!);
    expect(layout.authorLine).toContain("Chaos Gremlin [BOT]");
    expect(layout.championName).toContain("Chaos Gremlin [BOT]");
    expect(layout.ctaLine).toBe("Play free at app.prompty.games");
    expect(layout.captionLines.join(" ")).not.toContain("SEC999");
    expect(layout.captionLines.join(" ")).not.toContain("Top Secret Office Joke");

    const overlaySvg = buildRecapOgTextOverlaySvg(recap!);
    const fallbackSvg = buildFallbackArtworkSvg();
    expect(overlaySvg).not.toMatch(/<text\b/i);
    expect(overlaySvg).not.toMatch(/<tspan\b/i);
    expect(overlaySvg).not.toContain("<foreignObject");
    expect(overlaySvg).toContain("<path ");
    expect(overlaySvg).not.toContain("SEC999");
    expect(overlaySvg).not.toContain("Top Secret Office Joke");
    expect(fallbackSvg).not.toMatch(/<text\b/i);
    expect(fallbackSvg).not.toMatch(/<tspan\b/i);
    expect(fallbackSvg).toContain("<path ");

    const rendered = await t.action(
      internal.generate.ogRecap.renderRecapOgImage,
      { recapId },
    );
    expect(rendered).not.toBeNull();
    expect(rendered!.contentType).toBe("image/jpeg");

    const jpegBuffer = Buffer.from(rendered!.bytes);
    expect(jpegBuffer.subarray(0, 3).equals(JPEG_MAGIC)).toBe(true);
    expect(jpegBuffer.byteLength).toBeLessThan(300_000);

    const meta = await sharp(jpegBuffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);

    const rightPanelRaw = await sharp(jpegBuffer)
      .extract({ left: 620, top: 140, width: 530, height: 220 })
      .raw()
      .toBuffer();
    let brightTextPixels = 0;
    for (let i = 0; i < rightPanelRaw.length; i += 3) {
      if (
        rightPanelRaw[i] > 200 &&
        rightPanelRaw[i + 1] > 200 &&
        rightPanelRaw[i + 2] > 200
      ) {
        brightTextPixels += 1;
      }
    }
    expect(brightTextPixels).toBeGreaterThan(500);
  });

  it("wraps wide glyphs by exact pixel width, strips U+FFFE/U+FFFF cleanly, folds diacritics, and renders crisp text under FONTCONFIG_FILE=/dev/null", async () => {
    expect(stripControlChars("Hello\uFFFEWorld\uFFFF!\u0000")).toBe("HelloWorld!");
    expect(foldTextToGlyphAscii("Café crème brûlée — 100%")).toBe(
      "Cafe creme brulee - 100%",
    );

    const wideStyle = { scale: 4, letterSpacing: 0 };
    const wideLines = wrapVectorTextLines(
      "W".repeat(80),
      OG_RIGHT_COLUMN_WIDTH,
      4,
      wideStyle,
    );
    expect(wideLines.length).toBe(4);
    for (const line of wideLines) {
      expect(measureVectorTextWidth(line, wideStyle)).toBeLessThanOrEqual(
        OG_RIGHT_COLUMN_WIDTH,
      );
    }

    const t = convexTest(schema);
    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: false,
      winnerIsBot: false,
      promptTextOverride: `Café\uFFFE \uFFFF ${"W".repeat(60)}`,
    });
    const recap = await t.query(api.game.getPublicGameRecap, { recapId });
    expect(recap).not.toBeNull();

    const overlaySvg = buildRecapOgTextOverlaySvg(recap!);
    expect(overlaySvg).not.toMatch(/<text\b/i);
    expect(overlaySvg).not.toContain("\uFFFE");
    expect(overlaySvg).not.toContain("\uFFFF");

    const fontlessScript = `
      const sharp = require("sharp");
      const svg = process.env.TEST_SVG;
      sharp(Buffer.from(svg))
        .extract({ left: 620, top: 140, width: 530, height: 220 })
        .raw()
        .toBuffer()
        .then((buf) => {
          let bright = 0;
          for (let i = 0; i < buf.length; i += 4) {
            if (buf[i] > 200 && buf[i + 1] > 200 && buf[i + 2] > 200 && buf[i + 3] > 200) {
              bright++;
            }
          }
          process.stdout.write(String(bright));
        })
        .catch((err) => {
          console.error(err);
          process.exit(1);
        });
    `;
    const brightPixels = Number(
      execFileSync(process.execPath, ["-e", fontlessScript], {
        env: {
          ...process.env,
          FONTCONFIG_FILE: "/dev/null",
          FONTCONFIG_PATH: "/nonexistent",
          TEST_SVG: overlaySvg,
        },
        encoding: "utf8",
      }).trim(),
    );
    expect(brightPixels).toBeGreaterThan(500);
  });

  it("handles missing recap cleanly, falls back gracefully on corrupt artwork buffers, and never performs outbound HTTP fetch", async () => {
    const t = convexTest(schema);
    const missing = await t.action(
      internal.generate.ogRecap.renderRecapOgImage,
      { recapId: "nonexistent-recap-id" },
    );
    expect(missing).toBeNull();

    const { recapId } = await seedFinishedPrivateCustomRecap(t, {
      withStoredPng: false,
      winnerIsBot: false,
      externalImageUrl: "http://169.254.169.254/latest/meta-data/",
    });
    const recap = await t.query(api.game.getPublicGameRecap, { recapId });
    expect(recap).not.toBeNull();

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const rendered = await t.action(
        internal.generate.ogRecap.renderRecapOgImage,
        { recapId },
      );
      expect(rendered).not.toBeNull();
      expect(rendered!.contentType).toBe("image/jpeg");
      expect(fetchSpy).not.toHaveBeenCalled();

      const fallbackBytes = Buffer.from(rendered!.bytes);
      expect(fallbackBytes.subarray(0, 3).equals(JPEG_MAGIC)).toBe(true);
      expect(fallbackBytes.byteLength).toBeLessThan(300_000);
    } finally {
      fetchSpy.mockRestore();
    }

    const fallbackJpeg = await composeRecapOgImage(
      recap!,
      Buffer.from("not-a-valid-image"),
    );
    expect(fallbackJpeg.subarray(0, 3).equals(JPEG_MAGIC)).toBe(true);
    expect(fallbackJpeg.byteLength).toBeLessThan(300_000);
    const meta = await sharp(fallbackJpeg).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
  });

  it("serves escaped OG HTML without meta refresh at GET /og/recap and JPEG bytes at GET /og/recap-image without leaking private fields", async () => {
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
    expect(html).toContain('property="og:image:type" content="image/jpeg"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain(
      `property="og:url" content="https://app.prompty.games/recap/${encodeURIComponent(recapId)}"`,
    );
    expect(html).toContain(
      `rel="canonical" href="https://app.prompty.games/recap/${encodeURIComponent(recapId)}"`,
    );
    expect(html).toContain(
      `<a href="https://app.prompty.games/recap/${encodeURIComponent(recapId)}"`,
    );
    expect(html).not.toContain('http-equiv="refresh"');
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("SEC999");
    expect(html).not.toContain("Top Secret Office Joke");

    const imgRes = await t.fetch(
      `/og/recap-image?id=${encodeURIComponent(recapId)}`,
      { method: "GET" },
    );
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get("Content-Type")).toBe("image/jpeg");
    expect(imgRes.headers.get("Cache-Control")).toContain("s-maxage=86400");
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    expect(imgBuf.subarray(0, 3).equals(JPEG_MAGIC)).toBe(true);
    expect(imgBuf.byteLength).toBeLessThan(300_000);
    const meta = await sharp(imgBuf).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);

    const notFoundHtmlRes = await t.fetch("/og/recap?id=missing123", {
      method: "GET",
    });
    expect(notFoundHtmlRes.status).toBe(404);
    const notFoundHtml = await notFoundHtmlRes.text();
    expect(notFoundHtml).toContain("noindex");
    expect(notFoundHtml).not.toContain('http-equiv="refresh"');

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

  it("does not burn the guest's 1 free trial when leaving an unplayed waiting lobby", async () => {
    const t = convexTest(schema);
    const guestHostId = await t.run(async (ctx) => {
      return await ctx.db.insert("users", {
        isAnonymous: true,
      });
    });

    const hostClient = asUser(t, guestHostId);

    const firstRoom = await hostClient.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      {},
    );
    expect(firstRoom.resumed).toBe(false);

    await hostClient.mutation(api.rooms.players.leaveRoom, {
      roomId: firstRoom.roomId,
    });

    const abandonedRoom = await t.run((ctx) => ctx.db.get(firstRoom.roomId));
    expect(abandonedRoom?.status).toBe("finished");
    expect(abandonedRoom?.startedAt).toBeUndefined();

    const secondRoom = await hostClient.mutation(
      api.rooms.create.createGuestMultiplayerRoom,
      {},
    );
    expect(secondRoom.resumed).toBe(false);
    expect(secondRoom.roomId).not.toBe(firstRoom.roomId);
    expect(secondRoom.code).toHaveLength(6);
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
