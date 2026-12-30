export interface VectorTextStyle {
  scale: number;
  letterSpacing?: number;
}

export interface RenderVectorTextOptions extends VectorTextStyle {
  x: number;
  y: number;
  fill: string;
  align?: "start" | "center" | "end";
}

interface GlyphBitmap {
  width: number;
  rows: readonly string[];
}

function makeGlyph(rows: readonly string[]): GlyphBitmap {
  return {
    width: rows[0]?.length ?? 0,
    rows,
  };
}

const RAW_GLYPHS: Record<string, readonly string[]> = {
  " ": ["..", "..", "..", "..", "..", "..", ".."],
  "!": [
    "#",
    "#",
    "#",
    "#",
    "#",
    ".",
    "#",
  ],
  '"': [
    "#.#",
    "#.#",
    "#.#",
    "...",
    "...",
    "...",
    "...",
  ],
  "#": [
    ".#.#.",
    "#####",
    ".#.#.",
    ".#.#.",
    "#####",
    ".#.#.",
    ".....",
  ],
  "$": [
    "..#..",
    ".####",
    "#.#..",
    ".###.",
    "..#.#",
    "####.",
    "..#..",
  ],
  "%": [
    "##..#",
    "##.#.",
    "..#..",
    ".#...",
    "#..##",
    "...##",
    ".....",
  ],
  "&": [
    ".##..",
    "#..#.",
    ".##..",
    "#.#.#",
    "#..#.",
    "#..#.",
    ".##.#",
  ],
  "'": [
    "#",
    "#",
    ".",
    ".",
    ".",
    ".",
    ".",
  ],
  "(": [
    "..#",
    ".#.",
    "#..",
    "#..",
    "#..",
    ".#.",
    "..#",
  ],
  ")": [
    "#..",
    ".#.",
    "..#",
    "..#",
    "..#",
    ".#.",
    "#..",
  ],
  "*": [
    ".....",
    "#.#.#",
    ".###.",
    "#####",
    ".###.",
    "#.#.#",
    ".....",
  ],
  "+": [
    ".....",
    "..#..",
    "..#..",
    "#####",
    "..#..",
    "..#..",
    ".....",
  ],
  ",": [
    "..",
    "..",
    "..",
    "..",
    "..",
    ".#",
    ".#",
    "#.",
    "..",
  ],
  "-": [
    "....",
    "....",
    "....",
    "####",
    "....",
    "....",
    "....",
  ],
  ".": [
    ".",
    ".",
    ".",
    ".",
    ".",
    ".",
    "#",
  ],
  "/": [
    "...#",
    "...#",
    "..#.",
    ".#..",
    ".#..",
    "#...",
    "#...",
  ],
  "0": [
    ".###.",
    "#...#",
    "#..##",
    "#.#.#",
    "##..#",
    "#...#",
    ".###.",
  ],
  "1": [
    "..#.",
    ".##.",
    "..#.",
    "..#.",
    "..#.",
    "..#.",
    "####",
  ],
  "2": [
    ".###.",
    "#...#",
    "....#",
    "..##.",
    ".#...",
    "#....",
    "#####",
  ],
  "3": [
    "####.",
    "....#",
    "....#",
    ".###.",
    "....#",
    "#...#",
    ".###.",
  ],
  "4": [
    "...#.",
    "..##.",
    ".#.#.",
    "#..#.",
    "#####",
    "...#.",
    "...#.",
  ],
  "5": [
    "#####",
    "#....",
    "####.",
    "....#",
    "....#",
    "#...#",
    ".###.",
  ],
  "6": [
    ".###.",
    "#....",
    "#....",
    "####.",
    "#...#",
    "#...#",
    ".###.",
  ],
  "7": [
    "#####",
    "....#",
    "...#.",
    "..#..",
    ".#...",
    ".#...",
    ".#...",
  ],
  "8": [
    ".###.",
    "#...#",
    "#...#",
    ".###.",
    "#...#",
    "#...#",
    ".###.",
  ],
  "9": [
    ".###.",
    "#...#",
    "#...#",
    ".####",
    "....#",
    "....#",
    ".###.",
  ],
  ":": [
    ".",
    ".",
    "#",
    ".",
    ".",
    "#",
    ".",
  ],
  ";": [
    "..",
    "..",
    ".#",
    "..",
    "..",
    ".#",
    ".#",
    "#.",
    "..",
  ],
  "<": [
    "...#",
    "..#.",
    ".#..",
    "#...",
    ".#..",
    "..#.",
    "...#",
  ],
  "=": [
    "....",
    "....",
    "####",
    "....",
    "####",
    "....",
    "....",
  ],
  ">": [
    "#...",
    ".#..",
    "..#.",
    "...#",
    "..#.",
    ".#..",
    "#...",
  ],
  "?": [
    ".###.",
    "#...#",
    "....#",
    "..##.",
    "..#..",
    ".....",
    "..#..",
  ],
  "@": [
    ".###.",
    "#...#",
    "#.###",
    "#.#.#",
    "#.###",
    "#....",
    ".####",
  ],
  A: [
    ".###.",
    "#...#",
    "#...#",
    "#####",
    "#...#",
    "#...#",
    "#...#",
  ],
  B: [
    "####.",
    "#...#",
    "#...#",
    "####.",
    "#...#",
    "#...#",
    "####.",
  ],
  C: [
    ".###.",
    "#...#",
    "#....",
    "#....",
    "#....",
    "#...#",
    ".###.",
  ],
  D: [
    "####.",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "####.",
  ],
  E: [
    "#####",
    "#....",
    "#....",
    "####.",
    "#....",
    "#....",
    "#####",
  ],
  F: [
    "#####",
    "#....",
    "#....",
    "####.",
    "#....",
    "#....",
    "#....",
  ],
  G: [
    ".###.",
    "#...#",
    "#....",
    "#.###",
    "#...#",
    "#...#",
    ".####",
  ],
  H: [
    "#...#",
    "#...#",
    "#...#",
    "#####",
    "#...#",
    "#...#",
    "#...#",
  ],
  I: [
    "###",
    ".#.",
    ".#.",
    ".#.",
    ".#.",
    ".#.",
    "###",
  ],
  J: [
    "..###",
    "...#.",
    "...#.",
    "...#.",
    "#..#.",
    "#..#.",
    ".##..",
  ],
  K: [
    "#...#",
    "#..#.",
    "#.#..",
    "##...",
    "#.#..",
    "#..#.",
    "#...#",
  ],
  L: [
    "#....",
    "#....",
    "#....",
    "#....",
    "#....",
    "#....",
    "#####",
  ],
  M: [
    "#...#",
    "##.##",
    "#.#.#",
    "#.#.#",
    "#...#",
    "#...#",
    "#...#",
  ],
  N: [
    "#...#",
    "##..#",
    "#.#.#",
    "#..##",
    "#...#",
    "#...#",
    "#...#",
  ],
  O: [
    ".###.",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    ".###.",
  ],
  P: [
    "####.",
    "#...#",
    "#...#",
    "####.",
    "#....",
    "#....",
    "#....",
  ],
  Q: [
    ".###.",
    "#...#",
    "#...#",
    "#...#",
    "#.#.#",
    "#..#.",
    ".##.#",
  ],
  R: [
    "####.",
    "#...#",
    "#...#",
    "####.",
    "#.#..",
    "#..#.",
    "#...#",
  ],
  S: [
    ".####",
    "#....",
    "#....",
    ".###.",
    "....#",
    "....#",
    "####.",
  ],
  T: [
    "#####",
    "..#..",
    "..#..",
    "..#..",
    "..#..",
    "..#..",
    "..#..",
  ],
  U: [
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    ".###.",
  ],
  V: [
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    "#...#",
    ".#.#.",
    "..#..",
  ],
  W: [
    "#...#",
    "#...#",
    "#...#",
    "#.#.#",
    "#.#.#",
    "##.##",
    "#...#",
  ],
  X: [
    "#...#",
    "#...#",
    ".#.#.",
    "..#..",
    ".#.#.",
    "#...#",
    "#...#",
  ],
  Y: [
    "#...#",
    "#...#",
    ".#.#.",
    "..#..",
    "..#..",
    "..#..",
    "..#..",
  ],
  Z: [
    "#####",
    "....#",
    "...#.",
    "..#..",
    ".#...",
    "#....",
    "#####",
  ],
  "[": [
    "###",
    "#..",
    "#..",
    "#..",
    "#..",
    "#..",
    "###",
  ],
  "\\": [
    "#...",
    "#...",
    ".#..",
    ".#..",
    "..#.",
    "...#",
    "...#",
  ],
  "]": [
    "###",
    "..#",
    "..#",
    "..#",
    "..#",
    "..#",
    "###",
  ],
  "^": [
    "..#..",
    ".#.#.",
    "#...#",
    ".....",
    ".....",
    ".....",
    ".....",
  ],
  _: [
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    "#####",
    ".....",
  ],
  "`": [
    "#.",
    ".#",
    "..",
    "..",
    "..",
    "..",
    "..",
  ],
  a: [
    "....",
    "....",
    ".###",
    "...#",
    ".###",
    "#..#",
    ".###",
  ],
  b: [
    "#...",
    "#...",
    "###.",
    "#..#",
    "#..#",
    "#..#",
    "###.",
  ],
  c: [
    "....",
    "....",
    ".###",
    "#...",
    "#...",
    "#...",
    ".###",
  ],
  d: [
    "...#",
    "...#",
    ".###",
    "#..#",
    "#..#",
    "#..#",
    ".###",
  ],
  e: [
    "....",
    "....",
    ".##.",
    "#..#",
    "####",
    "#...",
    ".###",
  ],
  f: [
    "..##",
    ".#..",
    "###.",
    ".#..",
    ".#..",
    ".#..",
    ".#..",
  ],
  g: [
    "....",
    "....",
    ".###",
    "#..#",
    "#..#",
    ".###",
    "...#",
    "###.",
    "....",
  ],
  h: [
    "#...",
    "#...",
    "###.",
    "#..#",
    "#..#",
    "#..#",
    "#..#",
  ],
  i: [
    "#",
    ".",
    "#",
    "#",
    "#",
    "#",
    "#",
  ],
  j: [
    "..#",
    "...",
    "..#",
    "..#",
    "..#",
    "..#",
    "..#",
    "##.",
    "...",
  ],
  k: [
    "#...",
    "#...",
    "#..#",
    "#.#.",
    "##..",
    "#.#.",
    "#..#",
  ],
  l: [
    "##",
    ".#",
    ".#",
    ".#",
    ".#",
    ".#",
    ".#",
  ],
  m: [
    ".....",
    ".....",
    "##.#.",
    "#.#.#",
    "#.#.#",
    "#.#.#",
    "#...#",
  ],
  n: [
    "....",
    "....",
    "###.",
    "#..#",
    "#..#",
    "#..#",
    "#..#",
  ],
  o: [
    "....",
    "....",
    ".##.",
    "#..#",
    "#..#",
    "#..#",
    ".##.",
  ],
  p: [
    "....",
    "....",
    "###.",
    "#..#",
    "#..#",
    "###.",
    "#...",
    "#...",
    "....",
  ],
  q: [
    "....",
    "....",
    ".###",
    "#..#",
    "#..#",
    ".###",
    "...#",
    "...#",
    "....",
  ],
  r: [
    "....",
    "....",
    "#.##",
    "##..",
    "#...",
    "#...",
    "#...",
  ],
  s: [
    "....",
    "....",
    ".###",
    "#...",
    ".##.",
    "...#",
    "###.",
  ],
  t: [
    ".#.",
    ".#.",
    "###",
    ".#.",
    ".#.",
    ".#.",
    "..#",
  ],
  u: [
    "....",
    "....",
    "#..#",
    "#..#",
    "#..#",
    "#..#",
    ".###",
  ],
  v: [
    ".....",
    ".....",
    "#...#",
    "#...#",
    ".#.#.",
    ".#.#.",
    "..#..",
  ],
  w: [
    ".....",
    ".....",
    "#...#",
    "#...#",
    "#.#.#",
    "#.#.#",
    ".#.#.",
  ],
  x: [
    "....",
    "....",
    "#..#",
    ".##.",
    ".##.",
    "#..#",
    "#..#",
  ],
  y: [
    "....",
    "....",
    "#..#",
    "#..#",
    "#..#",
    ".###",
    "...#",
    "###.",
    "....",
  ],
  z: [
    "....",
    "....",
    "####",
    "..#.",
    ".#..",
    "#...",
    "####",
  ],
  "{": [
    "..#",
    ".#.",
    ".#.",
    "#..",
    ".#.",
    ".#.",
    "..#",
  ],
  "|": [
    "#",
    "#",
    "#",
    "#",
    "#",
    "#",
    "#",
  ],
  "}": [
    "#..",
    ".#.",
    ".#.",
    "..#",
    ".#.",
    ".#.",
    "#..",
  ],
  "~": [
    ".....",
    ".....",
    ".#..#",
    "#.##.",
    ".....",
    ".....",
    ".....",
  ],
  "·": [
    "..",
    "..",
    "..",
    "##",
    "##",
    "..",
    "..",
  ],
};

const GLYPHS: Record<string, GlyphBitmap> = Object.fromEntries(
  Object.entries(RAW_GLYPHS).map(([char, rows]) => [char, makeGlyph(rows)]),
);

const FALLBACK_GLYPH_CHAR = "?";

export function stripControlChars(input: string): string {
  let result = "";
  for (let i = 0; i < input.length; ) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const low = input.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        result += input[i] + input[i + 1];
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (code >= 0xd800 && code <= 0xdfff) {
      i += 1;
      continue;
    }
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code !== 127 && code !== 0xfffe && code !== 0xffff)
    ) {
      result += input[i];
    }
    i += 1;
  }
  return result;
}

function isIgnorableFormatCodePoint(code: number): boolean {
  return (
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0xfe00 && code <= 0xfe0f) ||
    code === 0xfeff ||
    (code >= 0x0300 && code <= 0x036f)
  );
}

export function foldTextToGlyphAscii(input: string): string {
  const preMapped = stripControlChars(input)
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u2013\u2014\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u2027\u2219]/g, "·")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/\u00D7/g, "x")
    .replace(/\u00F7/g, "/")
    .replace(/\u2122/g, "TM")
    .replace(/\u00A9/g, "(c)")
    .replace(/\u00AE/g, "(R)");

  const decomposed = preMapped.normalize("NFKD");

  let result = "";
  for (const ch of decomposed) {
    const code = ch.codePointAt(0) ?? 0;
    if (isIgnorableFormatCodePoint(code)) {
      continue;
    }
    if (ch in GLYPHS) {
      result += ch;
    } else if (/\s/.test(ch)) {
      result += " ";
    } else {
      result += FALLBACK_GLYPH_CHAR;
    }
  }
  return result.replace(/\s+/g, " ").trim();
}

function getGlyph(char: string): GlyphBitmap {
  return GLYPHS[char] ?? GLYPHS[FALLBACK_GLYPH_CHAR];
}

export function measureVectorTextWidth(
  input: string,
  style: VectorTextStyle,
): number {
  const text = foldTextToGlyphAscii(input);
  if (!text) {
    return 0;
  }
  const letterSpacing = style.letterSpacing ?? 0;
  let units = 0;
  let count = 0;
  for (const ch of text) {
    if (count > 0) {
      units += 1 + letterSpacing;
    }
    units += getGlyph(ch).width;
    count += 1;
  }
  return units * style.scale;
}

function appendEllipsisToFit(
  text: string,
  maxWidthPx: number,
  style: VectorTextStyle,
): string {
  const ellipsis = "...";
  if (measureVectorTextWidth(ellipsis, style) > maxWidthPx) {
    return "";
  }
  const direct = `${text.trimEnd()}${ellipsis}`;
  if (measureVectorTextWidth(direct, style) <= maxWidthPx) {
    return direct;
  }

  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join("").trimEnd()}${ellipsis}`;
    if (measureVectorTextWidth(candidate, style) <= maxWidthPx) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const prefix = chars.slice(0, low).join("").trimEnd();
  return prefix.length > 0 ? `${prefix}${ellipsis}` : ellipsis;
}

export function truncateVectorText(
  input: string,
  maxWidthPx: number,
  style: VectorTextStyle,
): string {
  const text = foldTextToGlyphAscii(input);
  if (!text || maxWidthPx <= 0) {
    return "";
  }
  if (measureVectorTextWidth(text, style) <= maxWidthPx) {
    return text;
  }
  return appendEllipsisToFit(text, maxWidthPx, style);
}

function takeLongestFittingPrefix(
  token: string,
  maxWidthPx: number,
  style: VectorTextStyle,
): { head: string; rest: string } {
  const chars = Array.from(token);
  if (chars.length <= 1) {
    return { head: token, rest: "" };
  }

  let low = 1;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = chars.slice(0, mid).join("");
    if (measureVectorTextWidth(candidate, style) <= maxWidthPx) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  return {
    head: chars.slice(0, low).join(""),
    rest: chars.slice(low).join(""),
  };
}

export function wrapVectorTextLines(
  input: string,
  maxWidthPx: number,
  maxLines: number,
  style: VectorTextStyle,
): string[] {
  const text = foldTextToGlyphAscii(input);
  if (!text || maxWidthPx <= 0 || maxLines <= 0) {
    return [];
  }

  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  let truncated = false;

  const pushWord = (word: string) => {
    let remaining = word;
    while (remaining.length > 0) {
      if (lines.length >= maxLines) {
        truncated = true;
        return;
      }

      if (current.length === 0) {
        if (measureVectorTextWidth(remaining, style) <= maxWidthPx) {
          current = remaining;
          return;
        }
        if (lines.length === maxLines - 1) {
          current = truncateVectorText(remaining, maxWidthPx, style);
          truncated = true;
          return;
        }
        const { head, rest } = takeLongestFittingPrefix(
          remaining,
          maxWidthPx,
          style,
        );
        lines.push(head);
        remaining = rest;
        continue;
      }

      const candidate = `${current} ${remaining}`;
      if (measureVectorTextWidth(candidate, style) <= maxWidthPx) {
        current = candidate;
        return;
      }

      lines.push(current);
      current = "";
      if (lines.length >= maxLines) {
        truncated = true;
        return;
      }
    }
  };

  for (const word of words) {
    pushWord(word);
    if (truncated) {
      break;
    }
  }

  if (current.length > 0 && lines.length < maxLines) {
    lines.push(current);
  }

  if (truncated && lines.length > 0) {
    const lastIdx = lines.length - 1;
    const lastLine = lines[lastIdx];
    if (!lastLine.endsWith("...")) {
      lines[lastIdx] = appendEllipsisToFit(lastLine, maxWidthPx, style);
    }
  }

  return lines;
}

export function renderVectorTextPath(
  input: string,
  options: RenderVectorTextOptions,
): string {
  const text = foldTextToGlyphAscii(input);
  if (!text) {
    return "";
  }

  const letterSpacing = options.letterSpacing ?? 0;
  const totalWidthPx = measureVectorTextWidth(text, {
    scale: options.scale,
    letterSpacing,
  });

  const align = options.align ?? "start";
  const startX =
    align === "center"
      ? Math.round(options.x - totalWidthPx / 2)
      : align === "end"
        ? Math.round(options.x - totalWidthPx)
        : Math.round(options.x);
  const startY = Math.round(options.y);

  const segments: string[] = [];
  let cursorX = 0;

  for (const ch of text) {
    const glyph = getGlyph(ch);
    for (let rowIdx = 0; rowIdx < glyph.rows.length; rowIdx++) {
      const row = glyph.rows[rowIdx];
      let col = 0;
      while (col < row.length) {
        if (row[col] !== "#") {
          col += 1;
          continue;
        }
        const runStart = col;
        while (col < row.length && row[col] === "#") {
          col += 1;
        }
        const runLen = col - runStart;
        segments.push(`M${cursorX + runStart} ${rowIdx}h${runLen}v1h-${runLen}Z`);
      }
    }
    cursorX += glyph.width + 1 + letterSpacing;
  }

  if (segments.length === 0) {
    return "";
  }

  return `<path transform="translate(${startX},${startY}) scale(${options.scale})" d="${segments.join("")}" fill="${options.fill}" shape-rendering="crispEdges" />`;
}
