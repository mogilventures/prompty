import type { PublicGameRecapResult } from "../game/scoring";
import {
  measureVectorTextWidth,
  renderVectorTextPath,
  stripControlChars,
  truncateVectorText,
  wrapVectorTextLines,
} from "./pixelFont";

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_ARTWORK_SIZE = 520;
export const OG_ARTWORK_LEFT = 55;
export const OG_ARTWORK_TOP = 55;
export const OG_RIGHT_COLUMN_LEFT = 622;
export const OG_RIGHT_COLUMN_WIDTH = 526;
export const OG_CHAMPION_INNER_LEFT = 646;
export const OG_CHAMPION_INNER_RIGHT = 1124;
export const OG_CHAMPION_INNER_WIDTH =
  OG_CHAMPION_INNER_RIGHT - OG_CHAMPION_INNER_LEFT;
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

export interface RecapOgTextLayout {
  captionLines: string[];
  authorLine: string;
  championLabel: string;
  championName: string;
  championScoreLabel: string;
  statsLine: string;
  ctaLine: string;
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
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="${OG_IMAGE_WIDTH}" />
    <meta property="og:image:height" content="${OG_IMAGE_HEIGHT}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapedTitle}" />
    <meta name="twitter:description" content="${escapedDescription}" />
    <meta name="twitter:image" content="${escapedImageUrl}" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;700&display=swap" />
  </head>
  <body style="margin:0;background:#0d0d16;color:#f6f3ee;font-family:Figtree,system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
    <main>
      <h1 style="margin:0 0 12px;font-size:24px;">${escapedTitle}</h1>
      <p style="margin:0 0 20px;color:#a7a7b5;max-width:560px;">${escapedDescription}</p>
      <a href="${escapedPageUrl}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#fc6c9a;color:#0d0d16;font-weight:700;text-decoration:none;">View Match Recap on Prompty</a>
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
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;700&display=swap" />
  </head>
  <body style="margin:0;background:#0d0d16;color:#f6f3ee;font-family:Figtree,system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
    <main>
      <h1 style="margin:0 0 12px;font-size:24px;">Recap Not Found</h1>
      <a href="${escapeHtml(PUBLIC_APP_ORIGIN)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#fc6c9a;color:#0d0d16;font-weight:700;text-decoration:none;">Play Prompty Free</a>
    </main>
  </body>
</html>`;
}

export function buildFallbackArtworkSvg(size = OG_ARTWORK_SIZE): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 520 520">
  <defs>
    <linearGradient id="fallback-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#241a2c" />
      <stop offset="100%" stop-color="#0d0d16" />
    </linearGradient>
  </defs>
  <rect width="520" height="520" fill="url(#fallback-bg)" />
  <g stroke="#2b2b3d" stroke-width="1">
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
  <rect x="190" y="130" width="140" height="120" fill="#fc6c9a" />
  <rect x="150" y="150" width="40" height="60" fill="none" stroke="#fc6c9a" stroke-width="14" />
  <rect x="330" y="150" width="40" height="60" fill="none" stroke="#fc6c9a" stroke-width="14" />
  <rect x="240" y="250" width="40" height="54" fill="#fece34" />
  <rect x="195" y="304" width="130" height="28" fill="#fc6c9a" />
  <rect x="210" y="155" width="24" height="24" fill="#0d0d16" />
  <rect x="286" y="155" width="24" height="24" fill="#0d0d16" />
  <rect x="234" y="198" width="52" height="18" fill="#0d0d16" />
  ${renderVectorTextPath("PROMPTY", {
    x: 260,
    y: 372,
    scale: 4,
    letterSpacing: 1,
    fill: "#fc6c9a",
    align: "center",
  })}
  ${renderVectorTextPath("AI IMAGE PARTY RECAP", {
    x: 260,
    y: 418,
    scale: 2,
    letterSpacing: 1,
    fill: "#a7a7b5",
    align: "center",
  })}
</svg>`;
}

export function buildRecapOgBackgroundSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="card-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d0d16" />
      <stop offset="65%" stop-color="#13131f" />
      <stop offset="100%" stop-color="#161020" />
    </linearGradient>
    <linearGradient id="accent-border" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fc6c9a" />
      <stop offset="100%" stop-color="#fece34" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#card-bg)" />
  <rect x="18" y="18" width="1164" height="594" fill="none" stroke="url(#accent-border)" stroke-width="4" />
  <rect x="18" y="18" width="16" height="16" fill="#fc6c9a" />
  <rect x="1166" y="18" width="16" height="16" fill="#fece34" />
  <rect x="18" y="596" width="16" height="16" fill="#fece34" />
  <rect x="1166" y="596" width="16" height="16" fill="#fc6c9a" />
  <rect x="51" y="51" width="528" height="528" fill="#1b1b2a" stroke="#fc6c9a" stroke-width="4" />
</svg>`;
}

const CAPTION_STYLE = { scale: 4, letterSpacing: 0 } as const;
const AUTHOR_STYLE = { scale: 3, letterSpacing: 0 } as const;
const CHAMPION_LABEL_STYLE = { scale: 2, letterSpacing: 1 } as const;
const CHAMPION_NAME_STYLE = { scale: 3, letterSpacing: 0 } as const;
const CHAMPION_SCORE_STYLE = { scale: 3, letterSpacing: 0 } as const;
const STATS_STYLE = { scale: 2, letterSpacing: 0 } as const;
const CTA_STYLE = { scale: 3, letterSpacing: 0 } as const;

export function buildRecapOgTextLayout(
  recap: PublicGameRecapResult,
): RecapOgTextLayout {
  const featured = pickFeaturedRecapWinner(recap);
  const champion = formatChampionSummary(recap);
  const rawCaption = featured?.promptText
    ? `"${normalizeInlineText(featured.promptText)}"`
    : `"${normalizeInlineText(recap.roomName || "AI Image Party Chaos")}"`;
  const captionLines = wrapVectorTextLines(
    rawCaption,
    OG_RIGHT_COLUMN_WIDTH,
    4,
    CAPTION_STYLE,
  );

  const rawAuthorLine = featured
    ? `by ${formatPlayerNameWithBot(featured.authorName, featured.authorIsBot)}${
        featured.voteCount > 0
          ? ` · ${featured.voteCount} ${featured.voteCount === 1 ? "vote" : "votes"}`
          : ""
      }`
    : recap.roomName || "Prompty Match";
  const authorLine = truncateVectorText(
    rawAuthorLine,
    OG_RIGHT_COLUMN_WIDTH,
    AUTHOR_STYLE,
  );

  const championLabel = truncateVectorText(
    champion.label,
    OG_CHAMPION_INNER_WIDTH,
    CHAMPION_LABEL_STYLE,
  );
  const championScoreLabel = truncateVectorText(
    champion.scoreLabel,
    200,
    CHAMPION_SCORE_STYLE,
  );
  const scoreWidthPx = measureVectorTextWidth(
    championScoreLabel,
    CHAMPION_SCORE_STYLE,
  );
  const championName = truncateVectorText(
    champion.name,
    Math.max(120, OG_CHAMPION_INNER_WIDTH - scoreWidthPx - 20),
    CHAMPION_NAME_STYLE,
  );

  const roundsCount = Math.max(0, Math.round(recap.roundsPlayed));
  const playersCount = recap.podium.length;
  const rawStatsLine =
    playersCount > 0
      ? `${roundsCount} ${roundsCount === 1 ? "Round" : "Rounds"} · ${playersCount} ${playersCount === 1 ? "Player" : "Players"}`
      : `${roundsCount} ${roundsCount === 1 ? "Round" : "Rounds"} Played`;
  const statsLine = truncateVectorText(
    rawStatsLine,
    OG_CHAMPION_INNER_WIDTH,
    STATS_STYLE,
  );

  const ctaLine = truncateVectorText(
    "Play free at app.prompty.games",
    OG_RIGHT_COLUMN_WIDTH,
    CTA_STYLE,
  );

  return {
    captionLines,
    authorLine,
    championLabel,
    championName,
    championScoreLabel,
    statsLine,
    ctaLine,
  };
}

export function buildRecapOgTextOverlaySvg(recap: PublicGameRecapResult): string {
  const layout = buildRecapOgTextLayout(recap);
  const captionStartY = 150;
  const captionLineHeight = 42;
  const captionPaths = layout.captionLines
    .map((line, idx) =>
      renderVectorTextPath(line, {
        x: OG_RIGHT_COLUMN_LEFT,
        y: captionStartY + idx * captionLineHeight,
        ...CAPTION_STYLE,
        fill: "#f6f3ee",
      }),
    )
    .join("\n  ");

  const authorY = Math.min(
    captionStartY + Math.max(1, layout.captionLines.length) * captionLineHeight + 14,
    348,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 1200 630">
  <rect x="622" y="56" width="166" height="40" fill="#fc6c9a" />
  ${renderVectorTextPath("PROMPTY", {
    x: 705,
    y: 66,
    scale: 3,
    letterSpacing: 1,
    fill: "#0d0d16",
    align: "center",
  })}
  <rect x="802" y="56" width="174" height="40" fill="#14261f" stroke="#58da9d" stroke-width="2" />
  ${renderVectorTextPath("MATCH RECAP", {
    x: 889,
    y: 69,
    scale: 2,
    letterSpacing: 1,
    fill: "#58da9d",
    align: "center",
  })}

  ${renderVectorTextPath("WINNING PROMPT", {
    x: OG_RIGHT_COLUMN_LEFT,
    y: 118,
    scale: 2,
    letterSpacing: 1,
    fill: "#fc6c9a",
  })}

  ${captionPaths}

  ${renderVectorTextPath(layout.authorLine, {
    x: OG_RIGHT_COLUMN_LEFT,
    y: authorY,
    ...AUTHOR_STYLE,
    fill: "#fc6c9a",
  })}

  <rect x="622" y="398" width="526" height="114" fill="#1b1b2a" stroke="#fece34" stroke-width="2" />
  ${renderVectorTextPath(layout.championLabel, {
    x: OG_CHAMPION_INNER_LEFT,
    y: 414,
    ...CHAMPION_LABEL_STYLE,
    fill: "#fece34",
  })}
  ${renderVectorTextPath(layout.championName, {
    x: OG_CHAMPION_INNER_LEFT,
    y: 442,
    ...CHAMPION_NAME_STYLE,
    fill: "#f6f3ee",
  })}
  ${renderVectorTextPath(layout.championScoreLabel, {
    x: OG_CHAMPION_INNER_RIGHT,
    y: 442,
    ...CHAMPION_SCORE_STYLE,
    fill: "#58da9d",
    align: "end",
  })}
  ${renderVectorTextPath(layout.statsLine, {
    x: OG_CHAMPION_INNER_LEFT,
    y: 482,
    ...STATS_STYLE,
    fill: "#a7a7b5",
  })}

  <line x1="622" y1="538" x2="1148" y2="538" stroke="#2b2b3d" stroke-width="2" />
  ${renderVectorTextPath(layout.ctaLine, {
    x: OG_RIGHT_COLUMN_LEFT,
    y: 556,
    ...CTA_STYLE,
    fill: "#fc6c9a",
  })}
</svg>`;
}
