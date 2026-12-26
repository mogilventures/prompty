// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXPECTED_EXTERNAL_PACKAGES } from "../generate/externalPackageVersions";

const packageLock = JSON.parse(
  readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"),
) as { packages: Record<string, { version?: string } | undefined> };

describe("EXPECTED_EXTERNAL_PACKAGES", () => {
  it.each(Object.entries(EXPECTED_EXTERNAL_PACKAGES))(
    "matches the %s version in package-lock.json, so a bump changes a pushed Convex module",
    (name, expectedVersion) => {
      expect(packageLock.packages[`node_modules/${name}`]?.version).toBe(
        expectedVersion,
      );
    },
  );
});
