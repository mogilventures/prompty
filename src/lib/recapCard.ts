/**
 * 1080x1080 HTML5 Canvas renderer and download/share helpers for round Winner Recap Cards.
 */

export const RECAP_CARD_SIZE = 1080;

export interface WinnerCardInput {
  readonly roundNumber: number;
  readonly question: string;
  readonly promptText: string;
  readonly winnerName: string;
  readonly voteCount: number;
  readonly imageUrl: string;
  readonly isTie?: boolean;
  readonly tiedCount?: number;
}

export function formatWinnerCardFilename(roundNumber: number): string {
  const safeRound = Math.max(1, Math.floor(roundNumber || 1));
  return `prompty-round-${safeRound}-winner.png`;
}

export function canNativeShareFiles(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File === "function"
  );
}

/**
 * Pure greedy word-wrap helper with ellipsis truncation when exceeding maxLines.
 */
export function wrapTextLines(
  text: string,
  measureWidth: (candidate: string) => number,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned || maxLines <= 0) return [];

  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  const truncateWithEllipsis = (line: string): string => {
    const ellipsis = "…";
    let trimmed = line.trimEnd();
    while (trimmed.length > 1 && measureWidth(trimmed + ellipsis) > maxWidth) {
      trimmed = trimmed.slice(0, -1).trimEnd();
    }
    return `${trimmed}${ellipsis}`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;

    if (measureWidth(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (!current) {
      // Single word wider than maxWidth: hard-fit it on this line.
      if (lines.length === maxLines - 1) {
        lines.push(truncateWithEllipsis(word));
        return lines;
      }
      lines.push(truncateWithEllipsis(word));
      continue;
    }

    if (lines.length === maxLines - 1) {
      lines.push(truncateWithEllipsis(`${current} ${word}`));
      return lines;
    }

    lines.push(current);
    current = word;
  }

  if (current) {
    lines.push(
      measureWidth(current) <= maxWidth ? current : truncateWithEllipsis(current)
    );
  }

  return lines.slice(0, maxLines);
}

function loadCorsImage(imageUrl: string): Promise<HTMLImageElement | null> {
  if (!imageUrl || typeof Image === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeoutId = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 8000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      img.onload = null;
      img.onerror = null;
    };

    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      resolve(null);
    };

    img.src = imageUrl;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return;

  const srcAspect = sw / sh;
  const dstAspect = dw / dh;

  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;

  if (srcAspect > dstAspect) {
    cropW = sh * dstAspect;
    sx = (sw - cropW) / 2;
  } else {
    cropH = sw / dstAspect;
    sy = (sh - cropH) / 2;
  }

  ctx.drawImage(img, sx, sy, cropW, cropH, dx, dy, dw, dh);
}

function drawPixelCorners(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  size: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x - size / 2, y - size / 2, size, size);
  ctx.fillRect(x + w - size / 2, y - size / 2, size, size);
  ctx.fillRect(x - size / 2, y + h - size / 2, size, size);
  ctx.fillRect(x + w - size / 2, y + h - size / 2, size, size);
}

function drawFallbackArtwork(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  promptText: string
): void {
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, "#12231e");
  grad.addColorStop(1, "#0d1a24");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);

  // Retro checkerboard pixel accent
  ctx.fillStyle = "rgba(56, 217, 245, 0.08)";
  for (let gx = x; gx < x + size; gx += 32) {
    for (let gy = y; gy < y + size; gy += 32) {
      if (((gx + gy) / 32) % 2 === 0) {
        ctx.fillRect(gx, gy, 16, 16);
      }
    }
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#38d9f5";
  ctx.font = '700 24px "Courier New", ui-monospace, monospace';
  ctx.fillText("WINNING SUBMISSION", x + size / 2, y + size / 2 - 44);

  ctx.fillStyle = "#f4f7f5";
  ctx.font = '600 30px "Inter", system-ui, -apple-system, sans-serif';
  const lines = wrapTextLines(
    `"${promptText}"`,
    (text) => ctx.measureText(text).width,
    size - 80,
    4
  );
  lines.forEach((line, index) => {
    ctx.fillText(line, x + size / 2, y + size / 2 + 12 + index * 40);
  });

  ctx.textAlign = "left";
}

function paintCardToCanvas(
  input: WinnerCardInput,
  loadedImage: HTMLImageElement | null
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = RECAP_CARD_SIZE;
  canvas.height = RECAP_CARD_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context");
  }

  const size = RECAP_CARD_SIZE;
  const pad = 44;

  // 1. Background + subtle retro grid
  ctx.fillStyle = "#090d0b";
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(132, 204, 22, 0.06)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // 2. Outer retro double frame
  const frameX = pad;
  const frameY = pad;
  const frameW = size - pad * 2;
  const frameH = size - pad * 2;

  ctx.fillStyle = "#0e1513";
  ctx.fillRect(frameX, frameY, frameW, frameH);

  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 4;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  ctx.strokeStyle = "rgba(56, 217, 245, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(frameX + 10, frameY + 10, frameW - 20, frameH - 20);

  drawPixelCorners(ctx, frameX, frameY, frameW, frameH, 12, "#38d9f5");

  // 3. Top Header Bar
  const headerY = frameY + 34;
  const innerLeft = frameX + 36;
  const innerRight = frameX + frameW - 36;

  // Top-left badge: AI IMAGE PARTY · ROUND N
  const roundLabel = `AI IMAGE PARTY · ROUND ${Math.max(1, Math.floor(input.roundNumber || 1))}`;
  ctx.font = '700 22px "Courier New", ui-monospace, monospace';
  const roundBadgeWidth = Math.ceil(ctx.measureText(roundLabel).width) + 36;
  const badgeHeight = 46;

  ctx.fillStyle = "#84cc16";
  ctx.fillRect(innerLeft, headerY, roundBadgeWidth, badgeHeight);
  ctx.fillStyle = "#090d0b";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(roundLabel, innerLeft + 18, headerY + badgeHeight / 2 + 1);

  // Top-right vote pill
  const voteWord = input.voteCount === 1 ? "VOTE" : "VOTES";
  const voteLabel = input.isTie
    ? `TIE · ${input.voteCount} ${voteWord}`
    : `${input.voteCount} ${voteWord}`;
  const voteBadgeWidth = Math.ceil(ctx.measureText(voteLabel).width) + 34;

  ctx.fillStyle = "#162420";
  ctx.fillRect(innerRight - voteBadgeWidth, headerY, voteBadgeWidth, badgeHeight);
  ctx.strokeStyle = "#38d9f5";
  ctx.lineWidth = 2;
  ctx.strokeRect(innerRight - voteBadgeWidth, headerY, voteBadgeWidth, badgeHeight);

  ctx.fillStyle = "#38d9f5";
  ctx.textAlign = "center";
  ctx.fillText(
    voteLabel,
    innerRight - voteBadgeWidth / 2,
    headerY + badgeHeight / 2 + 1
  );

  // 4. Winning Artwork Stage (540x540 square centered)
  const artSize = 540;
  const artX = (size - artSize) / 2;
  const artY = headerY + badgeHeight + 28;

  // Soft pixel offset shadow behind artwork
  ctx.fillStyle = "rgba(132, 204, 22, 0.22)";
  ctx.fillRect(artX + 10, artY + 10, artSize, artSize);

  ctx.save();
  ctx.beginPath();
  ctx.rect(artX, artY, artSize, artSize);
  ctx.clip();

  if (loadedImage) {
    drawCoverImage(ctx, loadedImage, artX, artY, artSize, artSize);
  } else {
    drawFallbackArtwork(ctx, artX, artY, artSize, input.promptText);
  }
  ctx.restore();

  // Crisp 1px inner light outline + bold 4px frame around image
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(artX + 2, artY + 2, artSize - 4, artSize - 4);

  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 4;
  ctx.strokeRect(artX, artY, artSize, artSize);
  drawPixelCorners(ctx, artX, artY, artSize, artSize, 10, "#facc15");

  // 5. Prompt Question + Winning Prompt Panel
  const panelX = innerLeft;
  const panelY = artY + artSize + 30;
  const panelW = innerRight - innerLeft;
  const panelH = 196;

  ctx.fillStyle = "#131e1b";
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.fillStyle = "#84cc16";
  ctx.fillRect(panelX, panelY, 8, panelH);
  ctx.strokeStyle = "rgba(132, 204, 22, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  const textLeft = panelX + 28;
  const textMaxW = panelW - 52;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  // Prompt question (up to 2 lines)
  ctx.font = '600 22px "Inter", system-ui, -apple-system, sans-serif';
  ctx.fillStyle = "#94b8a6";
  const questionLines = wrapTextLines(
    input.question || "Round Prompt",
    (t) => ctx.measureText(t).width,
    textMaxW,
    2
  );
  let cursorY = panelY + 22;
  for (const line of questionLines) {
    ctx.fillText(line, textLeft, cursorY);
    cursorY += 30;
  }

  // Winning player's prompt text (up to 2 lines, bold)
  cursorY += 10;
  ctx.font = '700 30px "Inter", system-ui, -apple-system, sans-serif';
  ctx.fillStyle = "#f8faf9";
  const promptLines = wrapTextLines(
    `"${input.promptText}"`,
    (t) => ctx.measureText(t).width,
    textMaxW,
    2
  );
  for (const line of promptLines) {
    ctx.fillText(line, textLeft, cursorY);
    cursorY += 38;
  }

  // 6. Footer Row: Winner attribution + prompty.games watermark
  const footerY = frameY + frameH - 64;
  ctx.strokeStyle = "rgba(148, 184, 166, 0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerLeft, footerY - 14);
  ctx.lineTo(innerRight, footerY - 14);
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = '700 26px "Inter", system-ui, -apple-system, sans-serif';
  ctx.fillStyle = "#facc15";
  const winnerPrefix = input.isTie && input.tiedCount && input.tiedCount > 1
    ? `★ TIED WINNER (${input.tiedCount}x) · `
    : "★ WINNER · ";
  const safeWinner = input.winnerName.trim() || "Round Champion";
  const winnerText = `${winnerPrefix}${safeWinner}`;
  const trimmedWinner = wrapTextLines(
    winnerText,
    (t) => ctx.measureText(t).width,
    panelW - 260,
    1
  )[0] ?? winnerText;
  ctx.fillText(trimmedWinner, innerLeft, footerY + 14);

  ctx.textAlign = "right";
  ctx.font = '700 24px "Courier New", ui-monospace, monospace';
  ctx.fillStyle = "#94b8a6";
  ctx.fillText("prompty.games", innerRight, footerY + 14);

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Canvas toBlob returned null"));
        }
      }, "image/png");
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Render a 1080x1080 PNG Blob of the round Winner Recap Card.
 * Falls back gracefully to a styled untainted frame if CORS blocks image pixel reads.
 */
export async function renderWinnerCardBlob(input: WinnerCardInput): Promise<Blob> {
  const loadedImage = await loadCorsImage(input.imageUrl);
  const canvas = paintCardToCanvas(input, loadedImage);

  try {
    return await canvasToBlob(canvas);
  } catch {
    // CORS-tainted canvas fallback: re-render cleanly without external pixels.
    const fallbackCanvas = paintCardToCanvas(input, null);
    return await canvasToBlob(fallbackCanvas);
  }
}

/**
 * Render a 1080x1080 PNG Data URL of the round Winner Recap Card.
 * Falls back gracefully to a styled untainted frame if CORS blocks image pixel reads.
 */
export async function renderWinnerCardDataUrl(
  input: WinnerCardInput
): Promise<string> {
  const loadedImage = await loadCorsImage(input.imageUrl);
  const canvas = paintCardToCanvas(input, loadedImage);

  try {
    return canvas.toDataURL("image/png");
  } catch {
    const fallbackCanvas = paintCardToCanvas(input, null);
    return fallbackCanvas.toDataURL("image/png");
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

/**
 * Render and trigger a PNG download of the 1080x1080 Winner Recap Card.
 */
export async function downloadWinnerCard(input: WinnerCardInput): Promise<void> {
  const blob = await renderWinnerCardBlob(input);
  triggerBlobDownload(blob, formatWinnerCardFilename(input.roundNumber));
}

/**
 * Share the 1080x1080 Winner Recap Card via Web Share API (files) when available,
 * otherwise download the PNG directly.
 */
export async function shareWinnerCard(
  input: WinnerCardInput
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await renderWinnerCardBlob(input);
  const filename = formatWinnerCardFilename(input.roundNumber);

  if (canNativeShareFiles()) {
    const file = new File([blob], filename, { type: "image/png" });
    const shareData: ShareData = {
      files: [file],
      title: `AI Image Party — Round ${input.roundNumber} Winner`,
      text: `"${input.promptText}" won Round ${input.roundNumber} with ${input.voteCount} ${input.voteCount === 1 ? "vote" : "votes"}!`,
    };

    if (navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return "shared";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return "cancelled";
        }
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return "downloaded";
}
