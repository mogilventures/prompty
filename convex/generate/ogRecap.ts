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

const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;
const MAX_OG_JPEG_BYTES = 280_000;
const OG_JPEG_QUALITY_STEPS = [85, 78, 70, 60] as const;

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

async function loadFeaturedArtworkBytes(
  ctx: ActionCtx,
  recap: PublicGameRecapResult,
): Promise<Buffer | null> {
  const featured = pickFeaturedRecapWinner(recap);
  if (!featured) {
    return null;
  }

  return await loadArtworkFromStorage(ctx, featured.imageId);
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

export async function composeRecapOgImage(
  recap: PublicGameRecapResult,
  artworkBytes: Buffer | null,
): Promise<Buffer> {
  const [backgroundPng, artworkPng, textOverlayPng] = await Promise.all([
    sharp(Buffer.from(buildRecapOgBackgroundSvg())).png().toBuffer(),
    renderArtworkTile(artworkBytes),
    sharp(Buffer.from(buildRecapOgTextOverlaySvg(recap))).png().toBuffer(),
  ]);

  const { data: rawPixels, info } = await sharp(backgroundPng)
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
    .flatten({ background: "#0b1116" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let encoded = Buffer.alloc(0);
  for (const quality of OG_JPEG_QUALITY_STEPS) {
    encoded = await sharp(rawPixels, {
      raw: {
        width: info.width,
        height: info.height,
        channels: info.channels,
      },
    })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (encoded.byteLength <= MAX_OG_JPEG_BYTES) {
      return encoded;
    }
  }

  return encoded;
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

    const artworkBytes = await loadFeaturedArtworkBytes(ctx, recap);
    const jpegBuffer = await composeRecapOgImage(recap, artworkBytes);
    const bytes = Uint8Array.from(jpegBuffer).buffer;

    return {
      bytes,
      contentType: "image/jpeg",
    };
  },
});
