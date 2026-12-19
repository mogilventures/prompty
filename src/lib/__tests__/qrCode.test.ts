import { describe, it, expect } from "vitest";
import {
  computeFormatBits,
  computeReedSolomonEc,
  generateQrCode,
  qrMatrixToSvgPath,
} from "../qrCode";
import { formatWinnerCardFilename, wrapTextLines } from "../recapCard";

function assertFinderPattern(
  matrix: ReadonlyArray<ReadonlyArray<boolean>>,
  topRow: number,
  leftCol: number
) {
  for (let dr = 0; dr < 7; dr++) {
    for (let dc = 0; dc < 7; dc++) {
      const isOuterRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenterBlock = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      const expected = isOuterRing || isCenterBlock;
      expect(matrix[topRow + dr][leftCol + dc]).toBe(expected);
    }
  }
}

describe("QR Code Encoder (ISO/IEC 18004)", () => {
  it("matches ISO/IEC 18004 Annex I Reed-Solomon EC vector for V1-M", () => {
    // Standard ISO/IEC 18004 Annex I data codewords for "HELLO WORLD" (Version 1-M)
    const data = Uint8Array.from([
      32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17,
    ]);
    const ec = computeReedSolomonEc(data, 10);
    expect(Array.from(ec)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("matches ISO/IEC 18004 Table C.1 BCH format words", () => {
    expect(computeFormatBits("M", 0)).toBe(0x5412);
    expect(computeFormatBits("M", 1)).toBe(0x5125);
    expect(computeFormatBits("M", 4)).toBe(0x45f9);
    expect(computeFormatBits("L", 0)).toBe(0x77c4);
  });

  it("encodes https://app.prompty.games/join/ABCDEF with valid finder, timing, dark module, and format patterns", () => {
    const url = "https://app.prompty.games/join/ABCDEF";
    const qr = generateQrCode(url, "M");

    // 37 bytes fits Version 3-M (29x29, max 42 bytes)
    expect(qr.version).toBe(3);
    expect(qr.eccLevel).toBe("M");
    expect(qr.size).toBe(29);
    expect(qr.matrix).toHaveLength(29);
    qr.matrix.forEach((row) => expect(row).toHaveLength(29));

    // 1. All 3 7x7 finder patterns at top-left, top-right, bottom-left
    assertFinderPattern(qr.matrix, 0, 0);
    assertFinderPattern(qr.matrix, 0, qr.size - 7);
    assertFinderPattern(qr.matrix, qr.size - 7, 0);

    // 2. Separators around finders are light (false)
    for (let i = 0; i < 8; i++) {
      expect(qr.matrix[7][i]).toBe(false);
      expect(qr.matrix[i][7]).toBe(false);
      expect(qr.matrix[7][qr.size - 1 - i]).toBe(false);
      expect(qr.matrix[i][qr.size - 8]).toBe(false);
      expect(qr.matrix[qr.size - 8][i]).toBe(false);
      expect(qr.matrix[qr.size - 1 - i][7]).toBe(false);
    }

    // 3. Alternating timing patterns along row 6 and col 6
    for (let i = 8; i < qr.size - 8; i++) {
      expect(qr.matrix[6][i]).toBe(i % 2 === 0);
      expect(qr.matrix[i][6]).toBe(i % 2 === 0);
    }

    // 4. Fixed dark module at (size - 8, 8)
    expect(qr.matrix[qr.size - 8][8]).toBe(true);

    // 5. Version 3 alignment pattern centered at (22, 22)
    expect(qr.matrix[22][22]).toBe(true);
    expect(qr.matrix[21][22]).toBe(false);
    expect(qr.matrix[20][20]).toBe(true);

    // 6. Both format info copies match the exact BCH format word
    const expectedFormat = computeFormatBits(qr.eccLevel, qr.maskPattern);
    const copy1Coords: Array<[number, number]> = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    const copy2Coords: Array<[number, number]> = [
      [qr.size - 1, 8], [qr.size - 2, 8], [qr.size - 3, 8], [qr.size - 4, 8],
      [qr.size - 5, 8], [qr.size - 6, 8], [qr.size - 7, 8], [8, qr.size - 8],
      [8, qr.size - 7], [8, qr.size - 6], [8, qr.size - 5], [8, qr.size - 4],
      [8, qr.size - 3], [8, qr.size - 2], [8, qr.size - 1],
    ];
    for (let i = 0; i < 15; i++) {
      const bit = ((expectedFormat >> (14 - i)) & 1) === 1;
      const [r1, c1] = copy1Coords[i];
      const [r2, c2] = copy2Coords[i];
      expect(qr.matrix[r1][c1]).toBe(bit);
      expect(qr.matrix[r2][c2]).toBe(bit);
    }
  });

  it("is deterministic for identical URLs and distinct for different room codes", () => {
    const first = generateQrCode("https://app.prompty.games/join/ABCDEF");
    const second = generateQrCode("https://app.prompty.games/join/ABCDEF");
    const different = generateQrCode("https://app.prompty.games/join/XYZ987");

    expect(first.matrix).toEqual(second.matrix);
    expect(first.maskPattern).toBe(second.maskPattern);
    expect(first.matrix).not.toEqual(different.matrix);
  });

  it("supports short Version 1 payloads and multi-block Version 4-6 URLs", () => {
    const shortQr = generateQrCode("JOIN/ABC", "M");
    expect(shortQr.version).toBe(1);
    expect(shortQr.size).toBe(21);

    const longUrl =
      "https://prompty-preview-branch-2c-packs-qr-recap.vercel.app/join/ABCDEF";
    const longQr = generateQrCode(longUrl, "M");
    expect(longQr.version).toBeGreaterThanOrEqual(4);
    expect(longQr.size).toBe(21 + (longQr.version - 1) * 4);
    assertFinderPattern(longQr.matrix, 0, 0);
  });

  it("renders a quiet-zone-padded SVG path", () => {
    const qr = generateQrCode("https://app.prompty.games/join/ABCDEF");
    const svg = qrMatrixToSvgPath(qr.matrix, 4);

    expect(svg.viewBoxSize).toBe(qr.size + 8);
    expect(svg.path.startsWith("M4 4h7v1h-7z")).toBe(true);
  });
});

describe("Winner Recap Card helpers", () => {
  it("wraps lines cleanly and truncates with ellipsis when exceeding maxLines", () => {
    const monoWidth = (s: string) => s.length * 10;
    const lines = wrapTextLines(
      "A tiny hamster piloting a giant mech suit to rescue snacks",
      monoWidth,
      200,
      2
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("A tiny hamster");
    expect(lines[1].endsWith("…")).toBe(true);
    expect(monoWidth(lines[1])).toBeLessThanOrEqual(200);
  });

  it("formats deterministic PNG filenames", () => {
    expect(formatWinnerCardFilename(3)).toBe("prompty-round-3-winner.png");
    expect(formatWinnerCardFilename(0)).toBe("prompty-round-1-winner.png");
  });
});
