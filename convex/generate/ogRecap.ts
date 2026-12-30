"use node";

import sharp from "sharp";
import { v } from "convex/values";
import { internalAction, type ActionCtx } from "../_generated/server";
import { api, internal } from "../_generated/api";
import type { PublicGameRecapResult } from "../game/scoring";
import {
  buildFallbackArtworkSvg,
  buildRecapOgBackgroundSvg,
  buildRecapOgTextOverlaySvg,
  OG_ARTWORK_LEFT,
  OG_ARTWORK_SIZE,
  OG_ARTWORK_TOP,
  pickFeaturedRecapWinner,
} from "../lib/ogRecapMarkup";

const ARTWORK_FETCH_TIMEOUT_MS = 8_000;
const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

async function loadArtworkFromStorage(
  ctx: ActionCtx,
  imageId: PublicGameRecapResult["roundHighlights"][number]["winners"][number]["imageId"],
): Promise<Buffer | null> {
  try {
    const storageId = await ctx.runQuery(
      internal.game.getGeneratedImageStorageId,
      { imageId },
    );
    if (!storageId) {
      return null;
    }
    const blob = await ctx.storage.get(storageId);
    if (!blob || blob.size === 0 || blob.size > MAX_ARTWORK_BYTES) {
      return null;
    }
    return Buffer.from(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

async function fetchArtworkBytes(
  ctx: ActionCtx,
  recap: PublicGameRecapResult,
): Promise<Buffer | null> {
  const featured = pickFeaturedRecapWinner(recap);
  if (!featured) {
    return null;
  }

  const storedBytes = await loadArtworkFromStorage(ctx, featured.imageId);
  if (storedBytes) {
    return storedBytes;
  }

  if (!isHttpUrl(featured.imageUrl)) {
    return null;
  }

  try {
    const response = await fetch(featured.imageUrl, {
      signal: AbortSignal.timeout(ARTWORK_FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      return null;
    }
    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_ARTWORK_BYTES) {
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_ARTWORK_BYTES) {
      return null;
    }
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

async function renderFallbackArtworkTile(): Promise<Buffer> {
  return await sharp(Buffer.from(buildFallbackArtworkSvg(OG_ARTWORK_SIZE)))
    .png()
    .toBuffer();
}

async function renderArtworkTile(artworkBytes: Buffer | null): Promise<Buffer> {
  if (artworkBytes && artworkBytes.length > 0) {
    try {
      return await sharp(artworkBytes)
        .resize(OG_ARTWORK_SIZE, OG_ARTWORK_SIZE, {
          fit: "cover",
          position: "centre",
        })
        .png()
        .toBuffer();
    } catch {
      return await renderFallbackArtworkTile();
    }
  }

  return await renderFallbackArtworkTile();
}

export async function composeRecapOgPng(
  recap: PublicGameRecapResult,
  artworkBytes: Buffer | null,
): Promise<Buffer> {
  const [backgroundPng, artworkPng, textOverlayPng] = await Promise.all([
    sharp(Buffer.from(buildRecapOgBackgroundSvg())).png().toBuffer(),
    renderArtworkTile(artworkBytes),
    sharp(Buffer.from(buildRecapOgTextOverlaySvg(recap))).png().toBuffer(),
  ]);

  return await sharp(backgroundPng)
    .composite([
      {
        input: artworkPng,
        left: OG_ARTWORK_LEFT,
        top: OG_ARTWORK_TOP,
      },
      {
        input: textOverlayPng,
        left: 0,
        top: 0,
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export const renderRecapOgImage = internalAction({
  args: {
    recapId: v.string(),
  },
  returns: v.union(
    v.null(),
    v.object({
      bytes: v.bytes(),
      contentType: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const trimmedId = args.recapId.trim();
    if (!trimmedId || trimmedId.length > 128) {
      return null;
    }

    const recap = await ctx.runQuery(api.game.getPublicGameRecap, {
      recapId: trimmedId,
    });
    if (!recap) {
      return null;
    }

    const artworkBytes = await fetchArtworkBytes(ctx, recap);
    const pngBuffer = await composeRecapOgPng(recap, artworkBytes);
    const bytes = Uint8Array.from(pngBuffer).buffer;

    return {
      bytes,
      contentType: "image/png",
    };
  },
});
