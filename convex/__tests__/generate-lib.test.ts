// @vitest-environment node
import { describe, it, expect } from "vitest";
import sharp from "sharp";
import {
  createBaseImageFromPrompt,
  resizeAndConvertToWebp,
} from "../generate/lib";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

describe("convex/generate/lib sharp image pipeline", () => {
  describe("createBaseImageFromPrompt", () => {
    it("renders SVG prompt to a 512x512 PNG buffer by default", async () => {
      const pngBuffer = await createBaseImageFromPrompt(
        "A neon pixel cat playing synth in space"
      );

      expect(Buffer.isBuffer(pngBuffer)).toBe(true);
      expect(pngBuffer.length).toBeGreaterThan(0);
      expect(pngBuffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);

      const meta = await sharp(pngBuffer).metadata();
      expect(meta.format).toBe("png");
      expect(meta.width).toBe(512);
      expect(meta.height).toBe(512);
    });

    it("respects custom width and height dimensions", async () => {
      const pngBuffer = await createBaseImageFromPrompt("Retro arcade", 256, 128);

      const meta = await sharp(pngBuffer).metadata();
      expect(meta.format).toBe("png");
      expect(meta.width).toBe(256);
      expect(meta.height).toBe(128);
    });

    it("escapes XML/HTML special characters and handles long prompts without failing librsvg", async () => {
      const trickyPrompt =
        `<script>alert("x&y")</script> 'quoted' & <tag> ` +
        "a very long prompt exceeding fifty characters for truncation coverage";
      const pngBuffer = await createBaseImageFromPrompt(trickyPrompt, 512, 512);

      expect(pngBuffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      const meta = await sharp(pngBuffer).metadata();
      expect(meta.format).toBe("png");
      expect(meta.width).toBe(512);
      expect(meta.height).toBe(512);
    });
  });

  describe("resizeAndConvertToWebp", () => {
    it("converts a generated base PNG to WebP without enlarging smaller images", async () => {
      const basePng = await createBaseImageFromPrompt("Fallback pipeline check", 512, 512);
      const webpBuffer = await resizeAndConvertToWebp(basePng);

      expect(Buffer.isBuffer(webpBuffer)).toBe(true);
      expect(isWebpBuffer(webpBuffer)).toBe(true);

      const meta = await sharp(webpBuffer).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(512);
      expect(meta.height).toBe(512);
    });

    it("downsizes oversized landscape PNG to fit inside 2048x2048 while preserving aspect ratio", async () => {
      const oversizedPng = await sharp({
        create: {
          width: 3000,
          height: 1500,
          channels: 3,
          background: { r: 64, g: 128, b: 255 },
        },
      })
        .png()
        .toBuffer();

      const webpBuffer = await resizeAndConvertToWebp(oversizedPng);
      expect(isWebpBuffer(webpBuffer)).toBe(true);

      const meta = await sharp(webpBuffer).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(2048);
      expect(meta.height).toBe(1024);
    });

    it("downsizes oversized portrait JPEG to fit inside 2048x2048 while preserving aspect ratio", async () => {
      const oversizedJpeg = await sharp({
        create: {
          width: 1500,
          height: 3000,
          channels: 3,
          background: { r: 220, g: 80, b: 120 },
        },
      })
        .jpeg({ quality: 80 })
        .toBuffer();

      const webpBuffer = await resizeAndConvertToWebp(oversizedJpeg);
      expect(isWebpBuffer(webpBuffer)).toBe(true);

      const meta = await sharp(webpBuffer).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(1024);
      expect(meta.height).toBe(2048);
    });

    it("rejects corrupt non-image buffers", async () => {
      const invalidBuffer = Buffer.from("not a valid image payload");
      await expect(resizeAndConvertToWebp(invalidBuffer)).rejects.toThrow();
    });
  });
});
