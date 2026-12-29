export const RECAP_CARD_SIZE = 1080;

export type RecapCardAspect = "square" | "story";

export interface RecapCardConfig {
  readonly aspect: RecapCardAspect;
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: "1:1" | "9:16";
  readonly label: string;
  readonly fileTag: "1x1" | "9x16";
  readonly artSize: number;
  readonly maxPodiumEntries: number;
  readonly maxPromptLines: number;
}

export const RECAP_CARD_DIMENSIONS: Record<RecapCardAspect, RecapCardConfig> = {
  square: {
    aspect: "square",
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    label: "Square (1:1)",
    fileTag: "1x1",
    artSize: 430,
    maxPodiumEntries: 3,
    maxPromptLines: 2,
  },
  story: {
    aspect: "story",
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    label: "Story / Reels (9:16)",
    fileTag: "9x16",
    artSize: 780,
    maxPodiumEntries: 3,
    maxPromptLines: 3,
  },
} as const;

export function getRecapCardConfig(aspect: RecapCardAspect): RecapCardConfig {
  return RECAP_CARD_DIMENSIONS[aspect];
}

export interface WinnerCardInput {
  readonly roundNumber: number;
  readonly question: string;
  readonly promptText: string;
  readonly winnerName: string;
  readonly winnerIsBot?: boolean;
  readonly voteCount: number;
  readonly imageUrl: string;
  readonly isTie?: boolean;
  readonly tiedCount?: number;
}

export interface GameOverPodiumEntry {
  readonly rank: number;
  readonly displayName: string;
  readonly score: number;
  readonly isBot?: boolean;
}

export interface GameOverCardInput {
  readonly recapId?: string;
  readonly roomName: string;
  readonly roomCode?: string;
  readonly headline: string;
  readonly featuredQuestion: string;
  readonly featuredPromptText: string;
  readonly featuredAuthorName: string;
  readonly featuredAuthorIsBot?: boolean;
  readonly featuredVoteCount: number;
  readonly featuredImageUrl: string;
  readonly podium: ReadonlyArray<GameOverPodiumEntry>;
  readonly aspect: RecapCardAspect;
  readonly watermarkDomain?: string;
}

export function formatWinnerCardFilename(roundNumber: number): string {
  const safeRound = Math.max(1, Math.floor(roundNumber || 1));
  return `prompty-round-${safeRound}-winner.png`;
}

export function formatGameOverCardFilename(
  identifier: string | undefined,
  aspect: RecapCardAspect
): string {
  const normalizedCode =
    (identifier ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 12) || "match";
  const { fileTag } = getRecapCardConfig(aspect);
  return `prompty-${normalizedCode}-recap-${fileTag}.png`;
}

export function buildRecapWatermarkLine(
  recapId?: string,
  domain = "app.prompty.games"
): string {
  const cleanDomain = domain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const cleanRecapId = (recapId ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
  return cleanRecapId
    ? `${cleanDomain}/recap/${cleanRecapId}`
    : cleanDomain;
}

export function formatDisplayNameWithBotTag(
  displayName: string,
  isBot: boolean | undefined,
  measureWidth: (candidate: string) => number,
  maxWidth: number
): string {
  const cleaned = displayName.replace(/\s+/g, " ").trim() || "Player";
  if (!isBot) {
    return wrapTextLines(cleaned, measureWidth, maxWidth, 1)[0] ?? cleaned;
  }

  const botSuffix = " [BOT]";
  const fullLabel = `${cleaned}${botSuffix}`;
  if (measureWidth(fullLabel) <= maxWidth) {
    return fullLabel;
  }

  const ellipsisWithBot = `…${botSuffix}`;
  let trimmed = cleaned;
  while (
    trimmed.length > 1 &&
    measureWidth(`${trimmed}${ellipsisWithBot}`) > maxWidth
  ) {
    trimmed = trimmed.slice(0, -1).trimEnd();
  }

  if (measureWidth(`${trimmed}${ellipsisWithBot}`) <= maxWidth) {
    return `${trimmed}${ellipsisWithBot}`;
  }

  return "[BOT]";
}

export function canNativeShareFiles(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File === "function"
  );
}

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

function drawRetroBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pad: number
): { frameX: number; frameY: number; frameW: number; frameH: number } {
  ctx.fillStyle = "#090d0b";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(132, 204, 22, 0.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const frameX = pad;
  const frameY = pad;
  const frameW = width - pad * 2;
  const frameH = height - pad * 2;

  ctx.fillStyle = "#0e1513";
  ctx.fillRect(frameX, frameY, frameW, frameH);

  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 4;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  ctx.strokeStyle = "rgba(56, 217, 245, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(frameX + 10, frameY + 10, frameW - 20, frameH - 20);

  drawPixelCorners(ctx, frameX, frameY, frameW, frameH, 12, "#38d9f5");

  return { frameX, frameY, frameW, frameH };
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
  const { frameX, frameY, frameW, frameH } = drawRetroBackdrop(ctx, size, size, 44);

  const headerY = frameY + 34;
  const innerLeft = frameX + 36;
  const innerRight = frameX + frameW - 36;

  const roundLabel = `PROMPTY · ROUND ${Math.max(1, Math.floor(input.roundNumber || 1))}`;
  ctx.font = '700 22px "Courier New", ui-monospace, monospace';
  const roundBadgeWidth = Math.ceil(ctx.measureText(roundLabel).width) + 36;
  const badgeHeight = 46;

  ctx.fillStyle = "#84cc16";
  ctx.fillRect(innerLeft, headerY, roundBadgeWidth, badgeHeight);
  ctx.fillStyle = "#090d0b";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(roundLabel, innerLeft + 18, headerY + badgeHeight / 2 + 1);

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

  const artSize = 540;
  const artX = (size - artSize) / 2;
  const artY = headerY + badgeHeight + 28;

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

  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(artX + 2, artY + 2, artSize - 4, artSize - 4);

  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 4;
  ctx.strokeRect(artX, artY, artSize, artSize);
  drawPixelCorners(ctx, artX, artY, artSize, artSize, 10, "#facc15");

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
  const winnerPrefix =
    input.isTie && input.tiedCount && input.tiedCount > 1
      ? `★ TIED WINNER (${input.tiedCount}x) · `
      : "★ WINNER · ";
  const safeWinner = input.winnerName.trim() || "Round Champion";
  const prefixWidth = ctx.measureText(winnerPrefix).width;
  const maxWinnerNameWidth = Math.max(120, panelW - 260 - prefixWidth);
  const formattedWinnerName = formatDisplayNameWithBotTag(
    safeWinner,
    input.winnerIsBot,
    (t) => ctx.measureText(t).width,
    maxWinnerNameWidth
  );
  ctx.fillText(`${winnerPrefix}${formattedWinnerName}`, innerLeft, footerY + 14);

  ctx.textAlign = "right";
  ctx.font = '700 24px "Courier New", ui-monospace, monospace';
  ctx.fillStyle = "#94b8a6";
  ctx.fillText("app.prompty.games", innerRight, footerY + 14);

  return canvas;
}

function paintGameOverCardToCanvas(
  input: GameOverCardInput,
  loadedImage: HTMLImageElement | null
): HTMLCanvasElement {
  const config = getRecapCardConfig(input.aspect);
  const canvas = document.createElement("canvas");
  canvas.width = config.width;
  canvas.height = config.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context");
  }

  const isStory = config.aspect === "story";
  const pad = isStory ? 48 : 40;
  const { frameX, frameY, frameW, frameH } = drawRetroBackdrop(
    ctx,
    config.width,
    config.height,
    pad
  );

  const innerLeft = frameX + 36;
  const innerRight = frameX + frameW - 36;
  const innerW = innerRight - innerLeft;
  let cursorY = frameY + (isStory ? 42 : 30);

  const brandLabel = "PROMPTY · MATCH RECAP";
  ctx.font = `700 ${isStory ? 24 : 20}px "Courier New", ui-monospace, monospace`;
  const brandBadgeW = Math.ceil(ctx.measureText(brandLabel).width) + 34;
  const badgeH = isStory ? 50 : 42;

  ctx.fillStyle = "#84cc16";
  ctx.fillRect(innerLeft, cursorY, brandBadgeW, badgeH);
  ctx.fillStyle = "#090d0b";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(brandLabel, innerLeft + 17, cursorY + badgeH / 2 + 1);

  const cleanCode = input.roomCode?.trim().toUpperCase();
  if (cleanCode) {
    const codePill = `CODE ${cleanCode}`;
    const codeBadgeW = Math.ceil(ctx.measureText(codePill).width) + 30;
    ctx.fillStyle = "#162420";
    ctx.fillRect(innerRight - codeBadgeW, cursorY, codeBadgeW, badgeH);
    ctx.strokeStyle = "#38d9f5";
    ctx.lineWidth = 2;
    ctx.strokeRect(innerRight - codeBadgeW, cursorY, codeBadgeW, badgeH);
    ctx.fillStyle = "#38d9f5";
    ctx.textAlign = "center";
    ctx.fillText(codePill, innerRight - codeBadgeW / 2, cursorY + badgeH / 2 + 1);
  }

  cursorY += badgeH + (isStory ? 34 : 20);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#facc15";
  ctx.font = `700 ${isStory ? 46 : 34}px "Inter", system-ui, -apple-system, sans-serif`;
  const headlineLine =
    wrapTextLines(
      `★ ${input.headline}`,
      (t) => ctx.measureText(t).width,
      innerW,
      1
    )[0] ?? input.headline;
  ctx.fillText(headlineLine, innerLeft, cursorY);

  cursorY += isStory ? 66 : 48;

  const artSize = config.artSize;
  const artX = (config.width - artSize) / 2;
  const artY = cursorY;

  ctx.fillStyle = "rgba(132, 204, 22, 0.22)";
  ctx.fillRect(artX + 10, artY + 10, artSize, artSize);

  ctx.save();
  ctx.beginPath();
  ctx.rect(artX, artY, artSize, artSize);
  ctx.clip();

  if (loadedImage) {
    drawCoverImage(ctx, loadedImage, artX, artY, artSize, artSize);
  } else {
    drawFallbackArtwork(ctx, artX, artY, artSize, input.featuredPromptText);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(artX + 2, artY + 2, artSize - 4, artSize - 4);
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 4;
  ctx.strokeRect(artX, artY, artSize, artSize);
  drawPixelCorners(ctx, artX, artY, artSize, artSize, 10, "#facc15");

  cursorY = artY + artSize + (isStory ? 36 : 22);

  const promptPanelH = isStory ? 268 : 152;
  ctx.fillStyle = "#131e1b";
  ctx.fillRect(innerLeft, cursorY, innerW, promptPanelH);
  ctx.fillStyle = "#84cc16";
  ctx.fillRect(innerLeft, cursorY, 8, promptPanelH);
  ctx.strokeStyle = "rgba(132, 204, 22, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(innerLeft, cursorY, innerW, promptPanelH);

  const panelTextLeft = innerLeft + 26;
  const panelTextW = innerW - 50;
  let textY = cursorY + (isStory ? 24 : 16);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `600 ${isStory ? 26 : 19}px "Inter", system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "#94b8a6";
  const qLines = wrapTextLines(
    input.featuredQuestion || input.roomName,
    (t) => ctx.measureText(t).width,
    panelTextW,
    isStory ? 2 : 1
  );
  for (const line of qLines) {
    ctx.fillText(line, panelTextLeft, textY);
    textY += isStory ? 34 : 26;
  }

  textY += isStory ? 12 : 6;
  ctx.font = `700 ${isStory ? 34 : 24}px "Inter", system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "#f8faf9";
  const pLines = wrapTextLines(
    `"${input.featuredPromptText}"`,
    (t) => ctx.measureText(t).width,
    panelTextW,
    config.maxPromptLines
  );
  for (const line of pLines) {
    ctx.fillText(line, panelTextLeft, textY);
    textY += isStory ? 44 : 32;
  }

  const voteWord = input.featuredVoteCount === 1 ? "vote" : "votes";
  const voteSuffix = ` · ${input.featuredVoteCount} ${voteWord}`;
  const byPrefix = "by ";
  ctx.font = `600 ${isStory ? 22 : 18}px "Courier New", ui-monospace, monospace`;
  ctx.fillStyle = "#38d9f5";
  const maxAuthorW = Math.max(
    120,
    panelTextW - ctx.measureText(byPrefix).width - ctx.measureText(voteSuffix).width
  );
  const formattedAuthor = formatDisplayNameWithBotTag(
    input.featuredAuthorName,
    input.featuredAuthorIsBot,
    (t) => ctx.measureText(t).width,
    maxAuthorW
  );
  ctx.fillText(
    `${byPrefix}${formattedAuthor}${voteSuffix}`,
    panelTextLeft,
    cursorY + promptPanelH - (isStory ? 42 : 30)
  );

  cursorY += promptPanelH + (isStory ? 34 : 18);

  const podiumEntries = input.podium.slice(0, config.maxPodiumEntries);
  if (podiumEntries.length > 0) {
    const gap = 16;
    const slotW = (innerW - gap * (podiumEntries.length - 1)) / podiumEntries.length;
    const slotH = isStory ? 196 : 112;

    podiumEntries.forEach((entry, idx) => {
      const sx = innerLeft + idx * (slotW + gap);
      const isFirst = entry.rank === 1;

      ctx.fillStyle = isFirst ? "rgba(132, 204, 22, 0.16)" : "#131e1b";
      ctx.fillRect(sx, cursorY, slotW, slotH);
      ctx.strokeStyle = isFirst ? "#84cc16" : "rgba(148, 184, 166, 0.35)";
      ctx.lineWidth = isFirst ? 3 : 2;
      ctx.strokeRect(sx, cursorY, slotW, slotH);

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `700 ${isStory ? 24 : 18}px "Courier New", ui-monospace, monospace`;
      ctx.fillStyle = isFirst ? "#facc15" : "#94b8a6";
      ctx.fillText(`#${entry.rank}`, sx + slotW / 2, cursorY + (isStory ? 22 : 12));

      ctx.font = `700 ${isStory ? 26 : 20}px "Inter", system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = "#f8faf9";
      const safeName = formatDisplayNameWithBotTag(
        entry.displayName,
        entry.isBot,
        (t) => ctx.measureText(t).width,
        slotW - 24
      );
      ctx.fillText(safeName, sx + slotW / 2, cursorY + (isStory ? 68 : 40));

      ctx.font = `700 ${isStory ? 34 : 24}px "Courier New", ui-monospace, monospace`;
      ctx.fillStyle = "#84cc16";
      ctx.fillText(
        `${entry.score} PTS`,
        sx + slotW / 2,
        cursorY + (isStory ? 120 : 72)
      );
    });
  }

  const footerTop = frameY + frameH - (isStory ? 154 : 86);
  ctx.strokeStyle = "rgba(148, 184, 166, 0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerLeft, footerTop);
  ctx.lineTo(innerRight, footerTop);
  ctx.stroke();

  const watermarkUrl = buildRecapWatermarkLine(
    input.recapId,
    input.watermarkDomain
  );

  const pickFittingMonoFont = (
    text: string,
    maxW: number,
    sizes: ReadonlyArray<number>
  ): number => {
    for (const fontSize of sizes) {
      ctx.font = `700 ${fontSize}px "Courier New", ui-monospace, monospace`;
      if (ctx.measureText(text).width <= maxW) {
        return fontSize;
      }
    }
    return sizes[sizes.length - 1];
  };

  if (isStory) {
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#84cc16";
    ctx.font = '700 28px "Courier New", ui-monospace, monospace';
    ctx.fillText(
      "PLAY THIS PROMPT PACK FREE",
      config.width / 2,
      footerTop + 26
    );
    const urlSize = pickFittingMonoFont(watermarkUrl, innerW, [30, 26, 22, 18, 16]);
    ctx.fillStyle = "#f8faf9";
    ctx.font = `700 ${urlSize}px "Courier New", ui-monospace, monospace`;
    const fittedUrl =
      wrapTextLines(
        watermarkUrl,
        (t) => ctx.measureText(t).width,
        innerW,
        1
      )[0] ?? watermarkUrl;
    ctx.fillText(fittedUrl, config.width / 2, footerTop + 74);
  } else {
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#84cc16";
    const ctaText = "PLAY FREE · RECAP";
    ctx.font = '700 20px "Courier New", ui-monospace, monospace';
    const ctaW = ctx.measureText(ctaText).width;
    ctx.fillText(ctaText, innerLeft, footerTop + 42);

    const maxUrlW = Math.max(240, innerW - ctaW - 24);
    const urlSize = pickFittingMonoFont(watermarkUrl, maxUrlW, [20, 18, 16, 14]);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f8faf9";
    ctx.font = `700 ${urlSize}px "Courier New", ui-monospace, monospace`;
    const fittedUrl =
      wrapTextLines(
        watermarkUrl,
        (t) => ctx.measureText(t).width,
        maxUrlW,
        1
      )[0] ?? watermarkUrl;
    ctx.fillText(fittedUrl, innerRight, footerTop + 42);
  }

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

export async function renderWinnerCardBlob(input: WinnerCardInput): Promise<Blob> {
  const loadedImage = await loadCorsImage(input.imageUrl);
  const canvas = paintCardToCanvas(input, loadedImage);

  try {
    return await canvasToBlob(canvas);
  } catch {
    const fallbackCanvas = paintCardToCanvas(input, null);
    return await canvasToBlob(fallbackCanvas);
  }
}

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

export async function renderGameOverCardBlob(
  input: GameOverCardInput
): Promise<Blob> {
  const loadedImage = await loadCorsImage(input.featuredImageUrl);
  const canvas = paintGameOverCardToCanvas(input, loadedImage);

  try {
    return await canvasToBlob(canvas);
  } catch {
    const fallbackCanvas = paintGameOverCardToCanvas(input, null);
    return await canvasToBlob(fallbackCanvas);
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

export async function downloadWinnerCard(input: WinnerCardInput): Promise<void> {
  const blob = await renderWinnerCardBlob(input);
  triggerBlobDownload(blob, formatWinnerCardFilename(input.roundNumber));
}

export async function downloadGameOverCard(
  input: GameOverCardInput
): Promise<void> {
  const blob = await renderGameOverCardBlob(input);
  triggerBlobDownload(
    blob,
    formatGameOverCardFilename(input.roomCode ?? input.recapId, input.aspect)
  );
}

export async function shareWinnerCard(
  input: WinnerCardInput
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await renderWinnerCardBlob(input);
  const filename = formatWinnerCardFilename(input.roundNumber);

  if (canNativeShareFiles()) {
    const file = new File([blob], filename, { type: "image/png" });
    const shareData: ShareData = {
      files: [file],
      title: `Prompty — Round ${input.roundNumber} Winner`,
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

export async function shareGameOverCard(
  input: GameOverCardInput
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await renderGameOverCardBlob(input);
  const filename = formatGameOverCardFilename(
    input.roomCode ?? input.recapId,
    input.aspect
  );
  const config = getRecapCardConfig(input.aspect);

  if (canNativeShareFiles()) {
    const file = new File([blob], filename, { type: "image/png" });
    const shareData: ShareData = {
      files: [file],
      title: `Prompty — ${input.roomName} (${config.aspectRatio})`,
      text: `${input.headline} — "${input.featuredPromptText}" at ${buildRecapWatermarkLine(input.recapId, input.watermarkDomain)}`,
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
