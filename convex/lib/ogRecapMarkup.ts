import type { PublicGameRecapResult } from "../game/scoring";

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_ARTWORK_SIZE = 520;
export const OG_ARTWORK_LEFT = 55;
export const OG_ARTWORK_TOP = 55;
export const PUBLIC_APP_ORIGIN = "https://app.prompty.games";
export const DEFAULT_CONVEX_SITE_URL = "https://jovial-leopard-598.convex.site";

export interface FeaturedRecapWinner {
  imageId: PublicGameRecapResult["roundHighlights"][number]["winners"][number]["imageId"];
  imageUrl: string;
  promptText: string;
  authorName: string;
  authorIsBot: boolean;
  voteCount: number;
  roundNumber: number;
}

export interface RecapOgMetadata {
  title: string;
  description: string;
  pageUrl: string;
  imageUrl: string;
}

function stripControlChars(input: string): string {
  let result = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      result += input[i];
    }
  }
  return result;
}

export function normalizeInlineText(input: string): string {
  return stripControlChars(input).replace(/\s+/g, " ").trim();
}

export function escapeXml(input: string): string {
  return stripControlChars(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeHtml(input: string): string {
  return escapeXml(input);
}

export function truncateText(input: string, maxLength: number): string {
  const normalized = normalizeInlineText(input);
  if (maxLength <= 0) {
    return "";
  }
  if (normalized.length <= maxLength) {
    return normalized;
  }
  if (maxLength === 1) {
    return "…";
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export function wrapTextLines(
  input: string,
  maxCharsPerLine: number,
  maxLines: number,
): string[] {
  const normalized = normalizeInlineText(input);
  if (!normalized || maxCharsPerLine <= 0 || maxLines <= 0) {
    return [];
  }

  const words = normalized.split(" ");
  const lines: string[] = [];
  let current = "";
  let truncated = false;

  const pushToken = (token: string) => {
    let remaining = token;
    while (remaining.length > 0) {
      if (lines.length >= maxLines) {
        truncated = true;
        return;
      }

      if (current.length === 0) {
        if (remaining.length <= maxCharsPerLine) {
          current = remaining;
          return;
        }
        if (lines.length === maxLines - 1) {
          current = remaining.slice(0, Math.max(1, maxCharsPerLine - 1));
          truncated = true;
          return;
        }
        lines.push(remaining.slice(0, maxCharsPerLine));
        remaining = remaining.slice(maxCharsPerLine);
        continue;
      }

      const candidate = `${current} ${remaining}`;
      if (candidate.length <= maxCharsPerLine) {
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
    pushToken(word);
    if (truncated) {
      break;
    }
  }

  if (current.length > 0 && lines.length < maxLines) {
    lines.push(current);
  }

  if (truncated && lines.length > 0) {
    const lastIdx = lines.length - 1;
    const base = lines[lastIdx].slice(0, Math.max(1, maxCharsPerLine - 1)).trimEnd();
    lines[lastIdx] = `${base}…`;
  }

  return lines;
}

export function formatPlayerNameWithBot(name: string, isBot?: boolean): string {
  const cleanName = normalizeInlineText(name) || "Player";
  return isBot ? `${cleanName} [BOT]` : cleanName;
}

export function pickFeaturedRecapWinner(
  recap: Pick<PublicGameRecapResult, "roundHighlights">,
): FeaturedRecapWinner | null {
  let best: FeaturedRecapWinner | null = null;
  for (const round of recap.roundHighlights) {
    for (const winner of round.winners) {
      if (!best || winner.voteCount > best.voteCount) {
        best = {
          imageId: winner.imageId,
          imageUrl: winner.imageUrl,
          promptText: winner.promptText,
          authorName: winner.authorName,
          authorIsBot: winner.authorIsBot,
          voteCount: winner.voteCount,
          roundNumber: winner.roundNumber,
        };
      }
    }
  }
  return best;
}

export function formatChampionSummary(
  recap: Pick<PublicGameRecapResult, "winner" | "podium" | "roomName">,
): { label: string; name: string; scoreLabel: string } {
  const topWinners = recap.podium.filter((p) => p.rank === 1 && p.score > 0);
  if (topWinners.length > 1) {
    const names = topWinners
      .slice(0, 2)
      .map((p) => formatPlayerNameWithBot(p.displayName, p.isBot))
      .join(" & ");
    return {
      label: "CO-CHAMPIONS",
      name: truncateText(names, 28),
      scoreLabel: `${topWinners[0].score} pts`,
    };
  }
  if (recap.winner) {
    return {
      label: "CHAMPION",
      name: truncateText(
        formatPlayerNameWithBot(recap.winner.displayName, recap.winner.isBot),
        28,
      ),
      scoreLabel: `${recap.winner.score} pts`,
    };
  }
  if (topWinners.length === 1) {
    return {
      label: "CHAMPION",
      name: truncateText(
        formatPlayerNameWithBot(topWinners[0].displayName, topWinners[0].isBot),
        28,
      ),
      scoreLabel: `${topWinners[0].score} pts`,
    };
  }
  return {
    label: "MATCH",
    name: truncateText(recap.roomName || "Prompty Party", 28),
    scoreLabel: "Complete",
  };
}

export function buildRecapOgMetadata(
  recap: PublicGameRecapResult,
  requestedRecapId: string,
  convexSiteUrl: string,
): RecapOgMetadata {
  const canonicalId = recap.recapId ?? requestedRecapId;
  const encodedId = encodeURIComponent(canonicalId);
  const cleanConvexSiteUrl = (convexSiteUrl || DEFAULT_CONVEX_SITE_URL).replace(
    /\/+$/,
    "",
  );
  const pageUrl = `${PUBLIC_APP_ORIGIN}/recap/${encodedId}`;
  const imageUrl = `${cleanConvexSiteUrl}/og/recap-image?id=${encodedId}`;

  const champion = formatChampionSummary(recap);
  const featured = pickFeaturedRecapWinner(recap);
  const cleanRoomName = truncateText(recap.roomName || "Prompty Match", 42);
  const roundsLabel = `${recap.roundsPlayed} ${recap.roundsPlayed === 1 ? "round" : "rounds"}`;

  const title =
    champion.label === "MATCH"
      ? `${cleanRoomName} Recap — Prompty`
      : `${champion.name} won ${cleanRoomName} — Prompty Recap`;

  const description = featured
    ? `Winning prompt: “${truncateText(featured.promptText, 110)}” by ${formatPlayerNameWithBot(featured.authorName, featured.authorIsBot)} · ${roundsLabel}. Play free at app.prompty.games`
    : `${roundsLabel} of hilarious AI image party chaos on Prompty. Play free at app.prompty.games`;

  return {
    title,
    description,
    pageUrl,
    imageUrl,
  };
}

export function renderRecapOgHtml(
  recap: PublicGameRecapResult,
  requestedRecapId: string,
  convexSiteUrl: string,
): string {
  const meta = buildRecapOgMetadata(recap, requestedRecapId, convexSiteUrl);
  const escapedTitle = escapeHtml(meta.title);
  const escapedDescription = escapeHtml(meta.description);
  const escapedPageUrl = escapeHtml(meta.pageUrl);
  const escapedImageUrl = escapeHtml(meta.imageUrl);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapedTitle}</title>
    <meta name="description" content="${escapedDescription}" />
    <link rel="canonical" href="${escapedPageUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Prompty" />
    <meta property="og:title" content="${escapedTitle}" />
    <meta property="og:description" content="${escapedDescription}" />
    <meta property="og:url" content="${escapedPageUrl}" />
    <meta property="og:image" content="${escapedImageUrl}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="${OG_IMAGE_WIDTH}" />
    <meta property="og:image:height" content="${OG_IMAGE_HEIGHT}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapedTitle}" />
    <meta name="twitter:description" content="${escapedDescription}" />
    <meta name="twitter:image" content="${escapedImageUrl}" />
    <meta http-equiv="refresh" content="0;url=${escapedPageUrl}" />
  </head>
  <body style="margin:0;background:#0b1116;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
    <main>
      <h1 style="margin:0 0 12px;font-size:24px;">${escapedTitle}</h1>
      <p style="margin:0 0 20px;color:#94a3b8;max-width:560px;">${escapedDescription}</p>
      <a href="${escapedPageUrl}" style="display:inline-block;padding:12px 20px;background:#84cc16;color:#0b1116;font-weight:700;text-decoration:none;">View Match Recap on Prompty</a>
    </main>
  </body>
</html>`;
}

export function renderNotFoundOgHtml(requestedRecapId: string): string {
  const safeUrl = requestedRecapId
    ? `${PUBLIC_APP_ORIGIN}/recap/${encodeURIComponent(requestedRecapId)}`
    : PUBLIC_APP_ORIGIN;
  const escapedUrl = escapeHtml(safeUrl);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Recap Not Found — Prompty</title>
    <meta name="description" content="This Prompty match recap is unavailable or has not finished yet." />
    <meta name="robots" content="noindex" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Prompty" />
    <meta property="og:title" content="Prompty — AI Image Party Game" />
    <meta property="og:description" content="Generate hilarious AI images to match crazy prompts with friends. Play free at app.prompty.games" />
    <meta property="og:url" content="${escapedUrl}" />
    <meta name="twitter:card" content="summary" />
    <meta http-equiv="refresh" content="0;url=${escapedUrl}" />
  </head>
  <body style="margin:0;background:#0b1116;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
    <main>
      <h1 style="margin:0 0 12px;font-size:24px;">Recap Not Found</h1>
      <a href="${escapeHtml(PUBLIC_APP_ORIGIN)}" style="display:inline-block;padding:12px 20px;background:#84cc16;color:#0b1116;font-weight:700;text-decoration:none;">Play Prompty Free</a>
    </main>
  </body>
</html>`;
}

export function buildFallbackArtworkSvg(size = OG_ARTWORK_SIZE): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 520 520">
  <defs>
    <linearGradient id="fallback-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#111d26" />
      <stop offset="100%" stop-color="#0b1116" />
    </linearGradient>
  </defs>
  <rect width="520" height="520" fill="url(#fallback-bg)" />
  <g stroke="#1e2f3c" stroke-width="1">
    <line x1="65" y1="0" x2="65" y2="520" />
    <line x1="130" y1="0" x2="130" y2="520" />
    <line x1="195" y1="0" x2="195" y2="520" />
    <line x1="260" y1="0" x2="260" y2="520" />
    <line x1="325" y1="0" x2="325" y2="520" />
    <line x1="390" y1="0" x2="390" y2="520" />
    <line x1="455" y1="0" x2="455" y2="520" />
    <line x1="0" y1="65" x2="520" y2="65" />
    <line x1="0" y1="130" x2="520" y2="130" />
    <line x1="0" y1="195" x2="520" y2="195" />
    <line x1="0" y1="260" x2="520" y2="260" />
    <line x1="0" y1="325" x2="520" y2="325" />
    <line x1="0" y1="390" x2="520" y2="390" />
    <line x1="0" y1="455" x2="520" y2="455" />
  </g>
  <rect x="190" y="130" width="140" height="120" fill="#84cc16" />
  <rect x="150" y="150" width="40" height="60" fill="none" stroke="#84cc16" stroke-width="14" />
  <rect x="330" y="150" width="40" height="60" fill="none" stroke="#84cc16" stroke-width="14" />
  <rect x="240" y="250" width="40" height="54" fill="#22c55e" />
  <rect x="195" y="304" width="130" height="28" fill="#84cc16" />
  <rect x="210" y="155" width="24" height="24" fill="#0b1116" />
  <rect x="286" y="155" width="24" height="24" fill="#0b1116" />
  <rect x="234" y="198" width="52" height="18" fill="#0b1116" />
  <text x="260" y="395" text-anchor="middle" fill="#a3e635" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="28" font-weight="700" letter-spacing="4">PROMPTY</text>
  <text x="260" y="430" text-anchor="middle" fill="#94a3b8" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="18" font-weight="600">AI IMAGE PARTY RECAP</text>
</svg>`;
}

export function buildRecapOgBackgroundSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="card-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1116" />
      <stop offset="65%" stop-color="#0e171f" />
      <stop offset="100%" stop-color="#091311" />
    </linearGradient>
    <linearGradient id="accent-border" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#84cc16" />
      <stop offset="100%" stop-color="#10b981" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#card-bg)" />
  <rect x="18" y="18" width="1164" height="594" fill="none" stroke="url(#accent-border)" stroke-width="4" />
  <rect x="18" y="18" width="16" height="16" fill="#84cc16" />
  <rect x="1166" y="18" width="16" height="16" fill="#10b981" />
  <rect x="18" y="596" width="16" height="16" fill="#10b981" />
  <rect x="1166" y="596" width="16" height="16" fill="#84cc16" />
  <rect x="51" y="51" width="528" height="528" fill="#111c24" stroke="#84cc16" stroke-width="4" />
</svg>`;
}

export function buildRecapOgTextOverlaySvg(recap: PublicGameRecapResult): string {
  const featured = pickFeaturedRecapWinner(recap);
  const champion = formatChampionSummary(recap);
  const rawCaption = featured?.promptText
    ? `“${normalizeInlineText(featured.promptText)}”`
    : `“${normalizeInlineText(recap.roomName || "AI Image Party Chaos")}”`;
  const captionLines = wrapTextLines(rawCaption, 26, 4);

  const authorLine = featured
    ? truncateText(
        `by ${formatPlayerNameWithBot(featured.authorName, featured.authorIsBot)}${
          featured.voteCount > 0
            ? ` · ${featured.voteCount} ${featured.voteCount === 1 ? "vote" : "votes"}`
            : ""
        }`,
        42,
      )
    : truncateText(recap.roomName || "Prompty Match", 42);

  const roundsCount = Math.max(0, Math.round(recap.roundsPlayed));
  const playersCount = recap.podium.length;
  const statsLine =
    playersCount > 0
      ? `${roundsCount} ${roundsCount === 1 ? "Round" : "Rounds"} · ${playersCount} ${playersCount === 1 ? "Player" : "Players"}`
      : `${roundsCount} ${roundsCount === 1 ? "Round" : "Rounds"} Played`;

  const captionStartY = 176;
  const captionLineHeight = 42;
  const captionTspans = captionLines
    .map(
      (line, idx) =>
        `<tspan x="622" y="${captionStartY + idx * captionLineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const authorY = captionStartY + Math.max(1, captionLines.length) * captionLineHeight + 12;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 1200 630">
  <rect x="622" y="56" width="166" height="40" fill="#84cc16" />
  <text x="705" y="83" text-anchor="middle" fill="#0b1116" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="22" font-weight="800" letter-spacing="3">PROMPTY</text>
  <rect x="802" y="56" width="174" height="40" fill="#112620" stroke="#10b981" stroke-width="2" />
  <text x="889" y="82" text-anchor="middle" fill="#34d399" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="16" font-weight="700" letter-spacing="2">MATCH RECAP</text>

  <text x="622" y="132" fill="#84cc16" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="15" font-weight="700" letter-spacing="2">WINNING PROMPT</text>

  <text fill="#f8fafc" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="30" font-weight="700">${captionTspans}</text>

  <text x="622" y="${Math.min(authorY, 372)}" fill="#a3e635" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="20" font-weight="600">${escapeXml(authorLine)}</text>

  <rect x="622" y="398" width="526" height="114" fill="#111c24" stroke="#22c55e" stroke-width="2" />
  <text x="646" y="430" fill="#34d399" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="14" font-weight="700" letter-spacing="2">${escapeXml(champion.label)}</text>
  <text x="646" y="468" fill="#f8fafc" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="26" font-weight="700">${escapeXml(champion.name)}</text>
  <text x="1124" y="468" text-anchor="end" fill="#84cc16" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="24" font-weight="700">${escapeXml(champion.scoreLabel)}</text>
  <text x="646" y="497" fill="#94a3b8" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="17" font-weight="600">${escapeXml(statsLine)}</text>

  <line x1="622" y1="538" x2="1148" y2="538" stroke="#1e293b" stroke-width="2" />
  <text x="622" y="574" fill="#a3e635" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="22" font-weight="700">Play free at app.prompty.games</text>
</svg>`;
}
