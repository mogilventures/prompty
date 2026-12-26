"use node";

import { VERSION as openaiVersion } from "openai/version";
import sharp from "sharp";
import { internalAction } from "../_generated/server";

export const EXPECTED_EXTERNAL_PACKAGES = {
  openai: "5.23.2",
  sharp: "0.33.5",
};

export const checkExternalPackageVersions = internalAction({
  args: {},
  handler: async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>',
    );
    const png = await sharp(svg).png().toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    return {
      expected: EXPECTED_EXTERNAL_PACKAGES,
      loaded: { openai: openaiVersion, sharp: sharp.versions.sharp },
      webpBytes: webp.length,
    };
  },
});
