/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Versions 1–6, Byte mode, ECC Levels L & M).
 * Produces an exact boolean module matrix and an optimized single-path SVG string.
 */

export type QrEccLevel = "L" | "M";

export interface QrCodeResult {
  readonly version: number;
  readonly eccLevel: QrEccLevel;
  readonly maskPattern: number;
  readonly size: number;
  /** Square matrix of size × size where true = dark module, false = light module. */
  readonly matrix: ReadonlyArray<ReadonlyArray<boolean>>;
}

interface VersionSpec {
  readonly version: number;
  readonly size: number;
  readonly alignmentCenter: number | null;
  readonly remainderBits: number;
  readonly blocks: Record<
    QrEccLevel,
    {
      readonly blockCount: number;
      readonly dataCodewordsPerBlock: number;
      readonly ecCodewordsPerBlock: number;
    }
  >;
}

// ISO/IEC 18004 Table 9 capacities for Versions 1–6 (all blocks are uniform size for L & M).
const VERSION_SPECS: ReadonlyArray<VersionSpec> = [
  {
    version: 1,
    size: 21,
    alignmentCenter: null,
    remainderBits: 0,
    blocks: {
      L: { blockCount: 1, dataCodewordsPerBlock: 19, ecCodewordsPerBlock: 7 },
      M: { blockCount: 1, dataCodewordsPerBlock: 16, ecCodewordsPerBlock: 10 },
    },
  },
  {
    version: 2,
    size: 25,
    alignmentCenter: 18,
    remainderBits: 7,
    blocks: {
      L: { blockCount: 1, dataCodewordsPerBlock: 34, ecCodewordsPerBlock: 10 },
      M: { blockCount: 1, dataCodewordsPerBlock: 28, ecCodewordsPerBlock: 16 },
    },
  },
  {
    version: 3,
    size: 29,
    alignmentCenter: 22,
    remainderBits: 7,
    blocks: {
      L: { blockCount: 1, dataCodewordsPerBlock: 55, ecCodewordsPerBlock: 15 },
      M: { blockCount: 1, dataCodewordsPerBlock: 44, ecCodewordsPerBlock: 26 },
    },
  },
  {
    version: 4,
    size: 33,
    alignmentCenter: 26,
    remainderBits: 7,
    blocks: {
      L: { blockCount: 1, dataCodewordsPerBlock: 80, ecCodewordsPerBlock: 20 },
      M: { blockCount: 2, dataCodewordsPerBlock: 32, ecCodewordsPerBlock: 18 },
    },
  },
  {
    version: 5,
    size: 37,
    alignmentCenter: 30,
    remainderBits: 7,
    blocks: {
      L: { blockCount: 1, dataCodewordsPerBlock: 108, ecCodewordsPerBlock: 26 },
      M: { blockCount: 2, dataCodewordsPerBlock: 43, ecCodewordsPerBlock: 24 },
    },
  },
  {
    version: 6,
    size: 41,
    alignmentCenter: 34,
    remainderBits: 7,
    blocks: {
      L: { blockCount: 2, dataCodewordsPerBlock: 68, ecCodewordsPerBlock: 18 },
      M: { blockCount: 4, dataCodewordsPerBlock: 27, ecCodewordsPerBlock: 16 },
    },
  },
];

// GF(256) lookup tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D).
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(ecCount: number): Uint8Array {
  let poly: number[] = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return Uint8Array.from(poly);
}

/**
 * Compute Reed-Solomon error correction bytes for a single data block.
 */
export function computeReedSolomonEc(
  data: Uint8Array,
  ecCount: number
): Uint8Array {
  const generator = buildRsGenerator(ecCount);
  const buffer = new Uint8Array(data.length + ecCount);
  buffer.set(data);

  for (let i = 0; i < data.length; i++) {
    const factor = buffer[i];
    if (factor !== 0) {
      for (let j = 1; j <= ecCount; j++) {
        buffer[i + j] ^= gfMul(generator[j], factor);
      }
    }
  }

  return buffer.slice(data.length);
}

/**
 * Compute the 15-bit BCH(15, 5) masked format word for (eccLevel, maskPattern).
 * ISO/IEC 18004 Table 25: L = 01, M = 00.
 */
export function computeFormatBits(
  eccLevel: QrEccLevel,
  maskPattern: number
): number {
  const eccIndicator = eccLevel === "L" ? 0b01 : 0b00;
  const data = (eccIndicator << 3) | (maskPattern & 0b111);
  let remainder = data << 10;
  const generator = 0x537;

  for (let bit = 14; bit >= 10; bit--) {
    if ((remainder >> bit) & 1) {
      remainder ^= generator << (bit - 10);
    }
  }

  return ((data << 10) | remainder) ^ 0x5412;
}

function selectVersionAndLevel(
  byteLength: number,
  preferredEcc: QrEccLevel
): { spec: VersionSpec; eccLevel: QrEccLevel } {
  const levelsToTry: QrEccLevel[] =
    preferredEcc === "M" ? ["M", "L"] : ["L", "M"];

  for (const level of levelsToTry) {
    for (const spec of VERSION_SPECS) {
      const cfg = spec.blocks[level];
      const totalDataBytes = cfg.blockCount * cfg.dataCodewordsPerBlock;
      // Byte mode uses 4-bit mode indicator + 8-bit char count (versions 1–9),
      // leaving (totalDataBytes - 2) full bytes of payload capacity.
      if (byteLength <= totalDataBytes - 2) {
        return { spec, eccLevel: level };
      }
    }
  }

  throw new Error(
    `QR payload too long (${byteLength} bytes). Maximum supported is 134 bytes.`
  );
}

function encodeByteModeCodewords(
  payload: Uint8Array,
  totalDataCodewords: number
): Uint8Array {
  const bits: number[] = [];
  const pushBits = (value: number, bitCount: number) => {
    for (let i = bitCount - 1; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  };

  // Byte mode indicator = 0100, 8-bit character count for versions 1–9
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const byte of payload) {
    pushBits(byte, 8);
  }

  const capacityBits = totalDataCodewords * 8;
  // Terminator: up to 4 zero bits
  const terminatorLength = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminatorLength; i++) {
    bits.push(0);
  }

  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(totalDataCodewords);
  let cwIndex = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bits[i + b];
    }
    codewords[cwIndex++] = byte;
  }

  // Alternate ISO pad bytes 0xEC and 0x11
  let toggle = false;
  while (cwIndex < totalDataCodewords) {
    codewords[cwIndex++] = toggle ? 0x11 : 0xec;
    toggle = !toggle;
  }

  return codewords;
}

function buildInterleavedBitStream(
  dataCodewords: Uint8Array,
  spec: VersionSpec,
  eccLevel: QrEccLevel
): number[] {
  const { blockCount, dataCodewordsPerBlock, ecCodewordsPerBlock } =
    spec.blocks[eccLevel];
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  for (let b = 0; b < blockCount; b++) {
    const start = b * dataCodewordsPerBlock;
    const blockData = dataCodewords.slice(start, start + dataCodewordsPerBlock);
    dataBlocks.push(blockData);
    ecBlocks.push(computeReedSolomonEc(blockData, ecCodewordsPerBlock));
  }

  const stream: number[] = [];
  const pushByte = (byte: number) => {
    for (let bit = 7; bit >= 0; bit--) {
      stream.push((byte >> bit) & 1);
    }
  };

  for (let i = 0; i < dataCodewordsPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) {
      pushByte(dataBlocks[b][i]);
    }
  }

  for (let i = 0; i < ecCodewordsPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) {
      pushByte(ecBlocks[b][i]);
    }
  }

  for (let i = 0; i < spec.remainderBits; i++) {
    stream.push(0);
  }

  return stream;
}

function createEmptyGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
}

function placeFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  topRow: number,
  leftCol: number
): void {
  const size = modules.length;
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = topRow + dr;
      const c = leftCol + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;

      const isSeparator = dr === -1 || dr === 7 || dc === -1 || dc === 7;
      const isOuterRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenterBlock = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;

      modules[r][c] = !isSeparator && (isOuterRing || isCenterBlock);
      isFunction[r][c] = true;
    }
  }
}

function placeAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist !== 1;
      isFunction[r][c] = true;
    }
  }
}

function placeFunctionPatterns(spec: VersionSpec): {
  modules: boolean[][];
  isFunction: boolean[][];
} {
  const { size, alignmentCenter } = spec;
  const modules = createEmptyGrid(size);
  const isFunction = createEmptyGrid(size);

  // 3 Finder patterns + 1-module white separators
  placeFinderPattern(modules, isFunction, 0, 0);
  placeFinderPattern(modules, isFunction, 0, size - 7);
  placeFinderPattern(modules, isFunction, size - 7, 0);

  // Alignment pattern for Versions 2–6
  if (alignmentCenter !== null) {
    placeAlignmentPattern(modules, isFunction, alignmentCenter, alignmentCenter);
  }

  // Timing patterns (row 6 and col 6)
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    modules[6][i] = dark;
    isFunction[6][i] = true;
    modules[i][6] = dark;
    isFunction[i][6] = true;
  }

  // Fixed dark module at (size - 8, 8)
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;

  // Reserve format info areas (filled during mask evaluation)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    isFunction[8][i] = true;
  }
  for (let i = size - 7; i < size; i++) {
    isFunction[i][8] = true;
  }

  return { modules, isFunction };
}

function placeDataBits(
  modules: boolean[][],
  isFunction: boolean[][],
  bitStream: ReadonlyArray<number>
): void {
  const size = modules.length;
  let bitIndex = 0;
  let goingUp = true;

  for (let col = size - 1; col >= 1; col -= 2) {
    // Skip vertical timing column 6
    if (col === 6) {
      col = 5;
    }

    for (let step = 0; step < size; step++) {
      const row = goingUp ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = col - offset;
        if (isFunction[row][c]) continue;
        modules[row][c] = bitIndex < bitStream.length ? bitStream[bitIndex] === 1 : false;
        bitIndex++;
      }
    }

    goingUp = !goingUp;
  }
}

function shouldMaskModule(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function writeFormatInfo(
  modules: boolean[][],
  eccLevel: QrEccLevel,
  maskPattern: number
): void {
  const size = modules.length;
  const formatWord = computeFormatBits(eccLevel, maskPattern);
  const bitAt = (index: number): boolean => ((formatWord >> index) & 1) === 1;

  // Copy 1: around top-left finder (MSB bit 14 -> LSB bit 0)
  const copy1Coords: ReadonlyArray<readonly [number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];

  // Copy 2: bottom-left col 8 (bits 14..8) + top-right row 8 (bits 7..0)
  const copy2Coords: ReadonlyArray<readonly [number, number]> = [
    [size - 1, 8],
    [size - 2, 8],
    [size - 3, 8],
    [size - 4, 8],
    [size - 5, 8],
    [size - 6, 8],
    [size - 7, 8],
    [8, size - 8],
    [8, size - 7],
    [8, size - 6],
    [8, size - 5],
    [8, size - 4],
    [8, size - 3],
    [8, size - 2],
    [8, size - 1],
  ];

  for (let i = 0; i < 15; i++) {
    const dark = bitAt(14 - i);
    const [r1, c1] = copy1Coords[i];
    const [r2, c2] = copy2Coords[i];
    modules[r1][c1] = dark;
    modules[r2][c2] = dark;
  }
}

const FINDER_LIKE_A = [true, false, true, true, true, false, true, false, false, false, false];
const FINDER_LIKE_B = [false, false, false, false, true, false, true, true, true, false, true];

function calculatePenaltyScore(modules: ReadonlyArray<ReadonlyArray<boolean>>): number {
  const size = modules.length;
  let penalty = 0;

  // Rule N1: adjacent same-color runs >= 5 in rows and columns
  for (let r = 0; r < size; r++) {
    let rowRun = 1;
    let colRun = 1;
    for (let i = 1; i < size; i++) {
      if (modules[r][i] === modules[r][i - 1]) {
        rowRun++;
      } else {
        if (rowRun >= 5) penalty += 3 + (rowRun - 5);
        rowRun = 1;
      }

      if (modules[i][r] === modules[i - 1][r]) {
        colRun++;
      } else {
        if (colRun >= 5) penalty += 3 + (colRun - 5);
        colRun = 1;
      }
    }
    if (rowRun >= 5) penalty += 3 + (rowRun - 5);
    if (colRun >= 5) penalty += 3 + (colRun - 5);
  }

  // Rule N2: 2×2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule N3: finder-like 1:1:3:1:1 patterns with 4-module light margin
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      let rowMatchA = true;
      let rowMatchB = true;
      let colMatchA = true;
      let colMatchB = true;

      for (let k = 0; k < 11; k++) {
        const rowVal = modules[r][c + k];
        if (rowVal !== FINDER_LIKE_A[k]) rowMatchA = false;
        if (rowVal !== FINDER_LIKE_B[k]) rowMatchB = false;

        const colVal = modules[c + k][r];
        if (colVal !== FINDER_LIKE_A[k]) colMatchA = false;
        if (colVal !== FINDER_LIKE_B[k]) colMatchB = false;
      }

      if (rowMatchA || rowMatchB) penalty += 40;
      if (colMatchA || colMatchB) penalty += 40;
    }
  }

  // Rule N4: dark/light balance deviation from 50%
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const total = size * size;
  const percent = (darkCount * 100) / total;
  const deviation = Math.floor(Math.abs(percent - 50) / 5);
  penalty += deviation * 10;

  return penalty;
}

/**
 * Generate a scannable QR code matrix for the given UTF-8 string.
 */
export function generateQrCode(
  text: string,
  preferredEcc: QrEccLevel = "M"
): QrCodeResult {
  const payload = new TextEncoder().encode(text);
  const { spec, eccLevel } = selectVersionAndLevel(payload.length, preferredEcc);
  const cfg = spec.blocks[eccLevel];
  const totalDataCodewords = cfg.blockCount * cfg.dataCodewordsPerBlock;

  const dataCodewords = encodeByteModeCodewords(payload, totalDataCodewords);
  const bitStream = buildInterleavedBitStream(dataCodewords, spec, eccLevel);

  const { modules: baseModules, isFunction } = placeFunctionPatterns(spec);
  placeDataBits(baseModules, isFunction, bitStream);

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestMatrix: boolean[][] = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((cell, c) =>
        isFunction[r][c] ? cell : shouldMaskModule(mask, r, c) ? !cell : cell
      )
    );
    writeFormatInfo(candidate, eccLevel, mask);

    const penalty = calculatePenaltyScore(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return {
    version: spec.version,
    eccLevel,
    maskPattern: bestMask,
    size: spec.size,
    matrix: bestMatrix,
  };
}

/**
 * Convert a QR code matrix into an optimized single SVG path (`d` attribute)
 * and total viewBox dimension including the mandatory quiet zone.
 */
export function qrMatrixToSvgPath(
  matrix: ReadonlyArray<ReadonlyArray<boolean>>,
  quietZone = 4
): { readonly path: string; readonly viewBoxSize: number } {
  const size = matrix.length;
  const parts: string[] = [];

  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!matrix[r][c]) {
        c++;
        continue;
      }
      const runStart = c;
      while (c < size && matrix[r][c]) {
        c++;
      }
      const runLength = c - runStart;
      const x = runStart + quietZone;
      const y = r + quietZone;
      parts.push(`M${x} ${y}h${runLength}v1h-${runLength}z`);
    }
  }

  return {
    path: parts.join(""),
    viewBoxSize: size + quietZone * 2,
  };
}
