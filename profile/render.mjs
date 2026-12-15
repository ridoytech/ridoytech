import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import * as simpleIcons from "simple-icons";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "profile", "config.json");
const dataPath = path.join(rootDir, "profile", "data", "github.json");
const cardsDir = path.join(rootDir, "profile", "cards");
const readmePath = path.join(rootDir, "README.md");

const FONT_DIR = path.join(
  rootDir,
  "node_modules",
  "@fontsource",
  "jetbrains-mono",
  "files"
);
const FONT_FAMILY = "JetBrains Mono";
const fontBuffers = {
  400: await fs.readFile(path.join(FONT_DIR, "jetbrains-mono-latin-400-normal.woff2")),
  700: await fs.readFile(path.join(FONT_DIR, "jetbrains-mono-latin-700-normal.woff2")),
};

const config = JSON.parse(await fs.readFile(configPath, "utf8"));

let ghData = null;
try {
  ghData = JSON.parse(await fs.readFile(dataPath, "utf8"));
} catch {
  ghData = buildSampleData();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(text, maxChars, maxLines = 3) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  const usedWords = lines.join(" ").split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > maxChars - 1) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.replace(/[\s.,;:]+$/, "")}…`;
  }
  return lines;
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatMonthYear(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatMonthShort(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function uniqueChars(texts) {
  const set = new Set([" ", ".", ",", "-", "–", "·", ":", "/", "↗", "■", "$", ">"]);
  for (const t of texts) {
    for (const ch of String(t ?? "")) set.add(ch);
  }
  return [...set].join("");
}

async function fontFaceCss(textList, weights = [400, 700]) {
  const subsetText = uniqueChars(textList);
  const rules = [];
  for (const w of weights) {
    const sub = await subsetFont(fontBuffers[w], subsetText, {
      targetFormat: "woff2",
    });
    const b64 = Buffer.from(sub).toString("base64");
    rules.push(
      `@font-face{font-family:"${FONT_FAMILY}";font-style:normal;font-weight:${w};font-display:block;src:url("data:font/woff2;base64,${b64}") format("woff2");}`
    );
  }
  return rules.join("\n");
}

function getIconSvgInner(iconKey, fillColor) {
  if (iconKey === "linkedin") {
    return `<rect x="2" y="2" width="20" height="20" rx="4" fill="none" stroke="${fillColor}" stroke-width="2"/><path d="M7.5 10.5v6.5M7.5 7.2v.2M11.5 17v-6.5M11.5 13a2.5 2.5 0 0 1 5 0v4" fill="none" stroke="${fillColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (iconKey === "globe") {
    return `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${fillColor}" stroke-width="1.9"/><path d="M2.5 12h19M12 2.5a14 14 0 0 1 0 19M12 2.5a14 14 0 0 0 0 19" fill="none" stroke="${fillColor}" stroke-width="1.7"/>`;
  }
  if (iconKey === "mail") {
    return `<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="${fillColor}" stroke-width="1.9"/><path d="m3.5 6 8.5 7 8.5-7" fill="none" stroke="${fillColor}" stroke-width="1.9" stroke-linejoin="round"/>`;
  }
  const icon = simpleIcons[iconKey];
  if (icon?.path) {
    return `<path d="${icon.path}" fill="${fillColor}"/>`;
  }
  return `<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="${fillColor}" stroke-width="2"/><rect x="9" y="9" width="6" height="6" rx="1" fill="${fillColor}"/>`;
}

function cardWrapper({ width, height, title, theme, fontCss, extraCss, body, radius = 16 }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
${fontCss}
    svg { font-family: "${FONT_FAMILY}", ui-monospace, SFMono-Regular, Menlo, monospace; }
    text { font-family: "${FONT_FAMILY}", ui-monospace, SFMono-Regular, Menlo, monospace; }
    .mono { font-family: "${FONT_FAMILY}", ui-monospace, SFMono-Regular, Menlo, monospace; }
${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .sheen-bar { opacity: 0 !important; }
      .rnd-layer { opacity: 0 !important; }
      .cursor-blink { opacity: 1 !important; }
    }
  </style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
${body}
</svg>
`;
}

function headerBar({ width, section, command, rightText, isSample, theme, padX = 36, y = 34 }) {
  let rightSvg = "";
  let rx = width - padX;
  if (isSample) {
    const pillW = 88;
    const pillX = rx - pillW;
    rightSvg += `<g>
      <rect x="${pillX}" y="${y - 16}" width="${pillW}" height="22" rx="6" fill="${theme.accentSoft}" stroke="${theme.borderStrong}" stroke-width="1"/>
      <text x="${pillX + pillW / 2}" y="${y - 1}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${theme.accent}">Sample data</text>
    </g>`;
    rx = pillX - 12;
  }
  if (rightText) {
    rightSvg += `<text x="${rx}" y="${y}" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.muted}">${esc(rightText)}</text>`;
  }
  const cmdX = padX + 18 + section.length * 8.6 + 14;
  return `  <g>
    <rect x="${padX}" y="${y - 10}" width="10" height="10" rx="2.2" fill="${theme.accent}"/>
    <text x="${padX + 18}" y="${y}" font-size="13.5" font-weight="700" fill="${theme.text}">${esc(section)}</text>
    <text x="${cmdX.toFixed(1)}" y="${y}" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(command)}</text>
    ${rightSvg}
    <line x1="${padX}" y1="${y + 16}" x2="${width - padX}" y2="${y + 16}" stroke="${theme.border}" stroke-width="1"/>
  </g>`;
}

// ---------------------------------------------------------------------------
// Deterministic Sample Data (only used when profile/data/github.json missing)
// ---------------------------------------------------------------------------

function buildSampleData() {
  const rng = mulberry32(hashSeed(`${config.username}-sample-v1`));
  const weeks = [];
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 52 * 7 - end.getUTCDay());

  let total = 0;
  for (let w = 0; w < 53; w++) {
    const days = [];
    const firstDay = new Date(start);
    firstDay.setUTCDate(start.getUTCDate() + w * 7);
    for (let d = 0; d < 7; d++) {
      const cur = new Date(firstDay);
      cur.setUTCDate(firstDay.getUTCDate() + d);
      if (cur > end) break;
      const inDemoStreak = w >= 33 && w <= 35 && !(w === 33 && d < 2) && !(w === 35 && d > 4);
      let count = 0;
      let level = 0;
      if (inDemoStreak) {
        count = 2 + Math.floor(rng() * 8);
        level = count >= 8 ? 4 : count >= 5 ? 3 : 2;
      } else {
        const roll = rng();
        if (roll > 0.72) {
          count = 1 + Math.floor(rng() * 7);
          level = count >= 6 ? 4 : count >= 4 ? 3 : count >= 2 ? 2 : 1;
        }
      }
      total += count;
      days.push({
        date: cur.toISOString().slice(0, 10),
        count,
        level,
        weekday: d,
      });
    }
    if (days.length) {
      weeks.push({
        firstDay: days[0].date,
        days,
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    isSample: true,
    username: config.username,
    followers: 12,
    stats: {
      commits: 248,
      prs: 18,
      issues: 9,
      stars: 14,
      repos: 35,
    },
    languages: [
      { name: "TypeScript", size: 410000 },
      { name: "JavaScript", size: 280000 },
      { name: "PHP", size: 170000 },
      { name: "Blade", size: 80000 },
      { name: "CSS", size: 42000 },
      { name: "HTML", size: 18000 },
    ],
    calendar: {
      totalContributions: total,
      weeks,
    },
  };
}

// ---------------------------------------------------------------------------
// 5x7 Pixel Font
// ---------------------------------------------------------------------------

const PIXEL_FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  " ": ["000", "000", "000", "000", "000", "000", "000"],
};

function buildTextBitmap(text) {
  const upper = String(text).toUpperCase().slice(0, 8);
  const rows = Array.from({ length: 7 }, () => []);
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = PIXEL_FONT[ch] || PIXEL_FONT[" "];
    for (let r = 0; r < 7; r++) {
      for (const bit of glyph[r]) rows[r].push(bit === "1");
      if (i < upper.length - 1) rows[r].push(false);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Avatar -> 40x40 Mosaic (7 shades with background isolation)
// ---------------------------------------------------------------------------

async function loadAvatarGrid() {
  const opts = config.avatarMosaic || {};
  const size = opts.gridSize || 40;
  const avatarPath = path.join(rootDir, config.avatar || "profile/avatar.jpg");
  const meta = await sharp(avatarPath).metadata();
  const side = Math.round(Math.min(meta.width, meta.height) / (opts.zoom || 1));
  const cx = meta.width / 2 + (opts.offsetX || 0) * meta.width;
  const cy = meta.height / 2 + (opts.offsetY || 0) * meta.height;
  const left = Math.max(0, Math.min(meta.width - side, Math.round(cx - side / 2)));
  const top = Math.max(0, Math.min(meta.height - side, Math.round(cy - side / 2)));

  const { data } = await sharp(avatarPath)
    .extract({ left, top, width: side, height: side })
    .resize(size, size, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgb = (r, c) => {
    const i = (r * size + c) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };

  // Detect whether corners are uniform plain light bg OR colorful gradient bg.
  const topRow = Array.from({ length: size }, (_, c) => rgb(0, c));
  const leftCol = Array.from({ length: size }, (_, r) => rgb(r, 0));
  const rightCol = Array.from({ length: size }, (_, r) => rgb(r, size - 1));

  // Estimate smooth background color for each pixel using edge interpolation
  // (skip lower-right shoulder region when estimating right background).
  const isBg = Array.from({ length: size }, () => Array(size).fill(false));
  const lum = Array.from({ length: size }, () => Array(size).fill(0));
  const sat = Array.from({ length: size }, () => Array(size).fill(0));
  const distGrid = Array.from({ length: size }, () => Array(size).fill(0));

  // Color distance to closest pixel in a background-edge sample bank (top row + left col + top 45% right col)
  const bgSeeds = [];
  for (let c = 0; c < size; c++) {
    bgSeeds.push(topRow[c]);
    bgSeeds.push(rgb(1, c));
  }
  for (let r = 0; r < size; r++) {
    bgSeeds.push(leftCol[r]);
    bgSeeds.push(rgb(r, 1));
    if (r < Math.round(size * 0.48)) {
      bgSeeds.push(rightCol[r]);
      bgSeeds.push(rgb(r, size - 2));
    }
  }
  // Check bottom-left corner too (often pure bg under profile chin)
  for (let r = Math.round(size * 0.65); r < size; r++) {
    for (let c = 0; c < 5; c++) bgSeeds.push(rgb(r, c));
  }

  // Average top row brightness to distinguish plain light bg vs moody gradient portrait
  const avgSeedLum =
    bgSeeds.reduce((s, p) => s + (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255, 0) /
    bgSeeds.length;
  const seedSpread = (() => {
    const mr = bgSeeds.reduce((s, p) => s + p[0], 0) / bgSeeds.length;
    const mg = bgSeeds.reduce((s, p) => s + p[1], 0) / bgSeeds.length;
    const mb = bgSeeds.reduce((s, p) => s + p[2], 0) / bgSeeds.length;
    return Math.sqrt(
      bgSeeds.reduce(
        (s, p) => s + (p[0] - mr) ** 2 + (p[1] - mg) ** 2 + (p[2] - mb) ** 2,
        0
      ) / bgSeeds.length
    );
  })();

  const isPlainBg = seedSpread < 28 && avgSeedLum > 0.65;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const [R, G, B] = rgb(r, c);
      const l = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
      const mx = Math.max(R, G, B);
      const mn = Math.min(R, G, B);
      const s = mx === 0 ? 0 : (mx - mn) / mx;
      lum[r][c] = l;
      sat[r][c] = s;

      // Nearest distance in RGB space to edge background seeds
      let minD = Infinity;
      for (const [sr, sg, sb] of bgSeeds) {
        const d = Math.hypot(R - sr, G - sg, B - sb);
        if (d < minD) minD = d;
      }
      distGrid[r][c] = minD;
    }
  }

  // Flood-fill background starting from border edges where color stays smooth/close to background
  const queue = [];
  const markSeed = (r, c) => {
    if (isBg[r][c]) return;
    if (isPlainBg) {
      if (lum[r][c] > 0.72 && distGrid[r][c] < 38) {
        isBg[r][c] = true;
        queue.push([r, c]);
      }
    } else {
      // Moody gradient bg: border pixels that aren't very dark silhouette
      if (lum[r][c] > 0.24) {
        isBg[r][c] = true;
        queue.push([r, c]);
      }
    }
  };

  for (let c = 0; c < size; c++) {
    markSeed(0, c);
    if (c < size * 0.25) markSeed(size - 1, c);
  }
  for (let r = 0; r < size; r++) {
    markSeed(r, 0);
    if (r < size * 0.5) markSeed(r, size - 1);
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  // Flood-fill through smooth background gradient (stops cleanly at silhouette & glasses/face edges)
  while (queue.length) {
    const [r, c] = queue.shift();
    const [pr, pg, pb] = rgb(r, c);
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size || isBg[nr][nc]) continue;
      const [nrR, nrG, nrB] = rgb(nr, nc);
      const stepDist = Math.hypot(nrR - pr, nrG - pg, nrB - pb);
      const nl = lum[nr][nc];
      if (isPlainBg) {
        if (nl > 0.68 && stepDist < 24 && distGrid[nr][nc] < 48) {
          isBg[nr][nc] = true;
          queue.push([nr, nc]);
        }
      } else {
        // Gradient bg: stay smooth AND avoid eating into bright warm skin/nose or dark hair
        // Bright face/nose sits right near center with warm lower-red-green gap? No — protect inner core by tighter stepDist!
        const inSubjectZone = nc > size * 0.25 && nr > size * 0.22 && nl < 0.72 && nrG < nrR - 10;
        const maxStep = stepDist < 28;
        const notHair = nl > 0.22;
        const closeToBgPalette = distGrid[nr][nc] < 54;
        if (maxStep && notHair && closeToBgPalette && !(inSubjectZone && nl < 0.52 && stepDist > 13)) {
          // Extra guard: don't cross bright rim light into inner face/neck
          const rimGuard = nrR > 215 && nrG > 140 && nc > size * 0.24 && nc < size * 0.58 && nr > size * 0.3;
          if (!rimGuard) {
            isBg[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }
    }
  }

  // Compute percentile stretch on foreground luminance for maximum contrast & facial detail
  const fgLums = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isBg[r][c]) fgLums.push(lum[r][c]);
    }
  }
  fgLums.sort((a, b) => a - b);
  const pLow = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.05)] : 0;
  const pHigh = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.96)] : 1;
  const span = Math.max(0.18, pHigh - pLow);

  const gridLight = Array.from({ length: size }, () => Array(size).fill(0));
  const gridDark = Array.from({ length: size }, () => Array(size).fill(0));

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isBg[r][c]) {
        gridLight[r][c] = 0;
        gridDark[r][c] = 0;
        continue;
      }
      // norm = 0 (darkest: hair, glasses, beard, sweater) .. 1 (brightest: rim light, nose, cheek)
      const rawNorm = Math.max(0, Math.min(1, (lum[r][c] - pLow) / span));
      const norm = Math.pow(rawNorm, 0.72); // lift facial midtones slightly

      // Light mode: dark hair/beard/features = darkest ink (6), bright face = lighter red (1..3)
      const lightLevel = Math.max(1, Math.min(6, Math.round(6 - norm * 5)));

      // Dark mode: flip shades so bright skin/rim/glasses pop brightest coral (6),
      // while hair/beard/sweater stay rich crimson (1..3) against empty #24100F.
      const darkLevel = Math.max(1, Math.min(6, Math.round(1 + Math.pow(norm, 0.85) * 5)));

      gridLight[r][c] = lightLevel;
      gridDark[r][c] = darkLevel;
    }
  }

  return { size, gridLight, gridDark };
}

// ---------------------------------------------------------------------------
// Streak Calculation
// ---------------------------------------------------------------------------

function computeCalendarStats(calendar) {
  const days = [];
  for (const w of calendar.weeks || []) {
    for (const d of w.days || []) days.push(d);
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longestLen = 0;
  let longestStart = "";
  let longestEnd = "";
  let runLen = 0;
  let runStart = "";

  for (let i = 0; i < days.length; i++) {
    if (days[i].count > 0) {
      if (runLen === 0) runStart = days[i].date;
      runLen++;
      if (runLen > longestLen) {
        longestLen = runLen;
        longestStart = runStart;
        longestEnd = days[i].date;
      }
    } else {
      runLen = 0;
    }
  }

  // Current streak: count backwards from latest day (allowing today = 0 if yesterday > 0)
  let currentLen = 0;
  let currentEnd = "";
  let currentStart = "";
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) idx--;
  if (idx >= 0 && days[idx].count > 0) {
    currentEnd = days[idx].date;
    while (idx >= 0 && days[idx].count > 0) {
      currentStart = days[idx].date;
      currentLen++;
      idx--;
    }
  }

  const longestDates = new Map();
  if (longestLen > 0) {
    let order = 0;
    for (const d of days) {
      if (d.date >= longestStart && d.date <= longestEnd) {
        longestDates.set(d.date, order++);
      }
    }
  }

  return {
    days,
    rangeStart: days[0]?.date || "",
    rangeEnd: days[days.length - 1]?.date || "",
    total: calendar.totalContributions ?? days.reduce((s, d) => s + d.count, 0),
    longest: { length: longestLen, start: longestStart, end: longestEnd },
    current: { length: currentLen, start: currentStart, end: currentEnd },
    longestDates,
  };
}

// ---------------------------------------------------------------------------
// Card 1: Header (1280 x 420)
// ---------------------------------------------------------------------------

async function renderHeader(mode, avatar) {
  const theme = config.theme[mode];
  const W = 1280;
  const H = 420;
  const grid = mode === "dark" ? avatar.gridDark : avatar.gridLight;
  const shades = theme.avatarShades;

  // Avatar frame on the left
  const boxX = 32;
  const boxY = 30;
  const boxS = 360;
  const n = avatar.size;
  const pitch = 8.6;
  const sq = 7.0;
  const gridSpan = (n - 1) * pitch + sq;
  const ax0 = boxX + (boxS - gridSpan) / 2;
  const ay0 = boxY + (boxS - gridSpan) / 2;

  const avRects = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const lvl = grid[r][c];
      const band = Math.floor((r + c) / 3); // 0..26
      const x = (ax0 + c * pitch).toFixed(1).replace(/\.0$/, "");
      const y = (ay0 + r * pitch).toFixed(1).replace(/\.0$/, "");
      avRects.push(
        `<rect class="av av-${band}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="1.5" fill="${shades[lvl]}"/>`
      );
    }
  }

  // Name 5x7 pixel font grid on the right
  const rightX = 426;
  const rightW = W - rightX - 36; // 818
  const bitmap = buildTextBitmap(config.headerName);
  const textCols = bitmap[0].length;
  const padCols = 2;
  const padRows = 1;
  const totalCols = textCols + padCols * 2;
  const totalRows = 7 + padRows * 2; // 9

  const nPitch = Math.min(20.5, rightW / totalCols);
  const nGap = Math.max(2.6, nPitch * 0.17);
  const nSq = nPitch - nGap;
  const nameGridW = totalCols * nPitch - nGap;
  const nx0 = rightX + (rightW - nameGridW) / 2;
  const ny0 = 86;

  const rng = mulberry32(hashSeed(`${config.headerName}-graph-${mode}`));
  const nameRects = [];
  const randRects = [];
  const emptyCol = theme.squares[0];
  const letterCol = mode === "dark" ? theme.squares[4] : theme.squares[3];
  const letterHighlight = mode === "dark" ? "#FF9A9E" : "#FF5A5E";

  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const x = (nx0 + c * nPitch).toFixed(1);
      const y = (ny0 + r * nPitch).toFixed(1);
      const inText =
        r >= padRows &&
        r < padRows + 7 &&
        c >= padCols &&
        c < padCols + textCols &&
        bitmap[r - padRows][c - padCols];

      // Random contribution graph square underneath that fades out as letters lock in
      const randRoll = rng();
      const randLvl = randRoll < 0.25 ? 0 : randRoll < 0.5 ? 1 : randRoll < 0.75 ? 2 : randRoll < 0.92 ? 3 : 4;
      const colBand = Math.floor(c / 2); // left-to-right reveal bands

      randRects.push(
        `<rect class="rg rg-${colBand}" x="${x}" y="${y}" width="${nSq.toFixed(1)}" height="${nSq.toFixed(1)}" rx="3.4" fill="${theme.squares[randLvl]}"/>`
      );

      if (inText) {
        nameRects.push(
          `<rect class="nm nm-${colBand}" x="${x}" y="${y}" width="${nSq.toFixed(1)}" height="${nSq.toFixed(1)}" rx="3.4" fill="${letterCol}"/>`
        );
      } else {
        nameRects.push(
          `<rect x="${x}" y="${y}" width="${nSq.toFixed(1)}" height="${nSq.toFixed(1)}" rx="3.4" fill="${emptyCol}"/>`
        );
      }
    }
  }

  // Band CSS for avatar wave & name left-to-right reveal (12s loop)
  const avBandsCss = [];
  for (let b = 0; b <= 26; b++) {
    const startPct = (2 + b * 0.65).toFixed(2);
    const endPct = (4.8 + b * 0.65).toFixed(2);
    const kf = `avk${b}`;
    avBandsCss.push(`
    @keyframes ${kf} {
      0%, ${startPct}% { opacity: 0.08; }
      ${endPct}%, 88% { opacity: 1; }
      95%, 100% { opacity: 0.08; }
    }
    .av-${b} { animation: ${kf} 12s ease-out infinite; }`);
  }

  const maxColBand = Math.floor((totalCols - 1) / 2);
  const nameBandsCss = [];
  for (let b = 0; b <= maxColBand; b++) {
    const s = (7 + b * 0.9).toFixed(2);
    const e = (10.5 + b * 0.9).toFixed(2);
    nameBandsCss.push(`
    @keyframes nmk${b} {
      0%, ${s}% { opacity: 0; }
      ${e}%, 88% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
    @keyframes rgk${b} {
      0%, ${s}% { opacity: 1; }
      ${e}%, 88% { opacity: 0; }
      95%, 100% { opacity: 1; }
    }
    .nm-${b} { animation: nmk${b} 12s ease-out infinite; }
    .rg-${b} { animation: rgk${b} 12s ease-out infinite; }`);
  }

  const extraCss = `
    .av, .nm { opacity: 1; }
    .rnd-layer { opacity: 0; }
    .sheen-bar { animation: sheenMove 12s ease-in-out infinite; opacity: 0; }
    @keyframes sheenMove {
      0%, 28% { transform: translateX(-180px); opacity: 0; }
      31% { opacity: 0.45; }
      44% { transform: translateX(${(nameGridW + 180).toFixed(0)}px); opacity: 0.45; }
      47%, 100% { transform: translateX(${(nameGridW + 180).toFixed(0)}px); opacity: 0; }
    }
    ${avBandsCss.join("")}
    ${nameBandsCss.join("")}
  `;

  const topLabel = `github.com/${config.username}`;
  const fullNameText = config.fullName || config.headerName;
  const roleText = config.role;
  const metaText = [config.location, config.organization, config.highlight]
    .filter(Boolean)
    .join("  ·  ");

  const fontCss = await fontFaceCss([
    "profile",
    topLabel,
    fullNameText,
    roleText,
    metaText,
    config.organization,
  ]);

  const sheenClipId = `nameClip-${mode}`;
  const sheenGradId = `sheenGrad-${mode}`;
  const gridH = totalRows * nPitch - nGap;

  const body = `
  <defs>
    <clipPath id="${sheenClipId}">
      <rect x="${nx0.toFixed(1)}" y="${ny0.toFixed(1)}" width="${nameGridW.toFixed(1)}" height="${gridH.toFixed(1)}" rx="6"/>
    </clipPath>
    <linearGradient id="${sheenGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${letterHighlight}" stop-opacity="0"/>
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="${letterHighlight}" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <!-- Left: 40x40 portrait mosaic -->
  <rect x="${boxX}" y="${boxY}" width="${boxS}" height="${boxS}" rx="12" fill="${theme.cardAlt}" stroke="${theme.border}" stroke-width="1"/>
  <g>
    ${avRects.join("\n    ")}
  </g>

  <!-- Right: Header bar + Name grid + Role + Location -->
  <g>
    <rect x="${rightX}" y="42" width="10" height="10" rx="2.2" fill="${theme.accent}"/>
    <text x="${rightX + 18}" y="52" font-size="13" font-weight="700" fill="${theme.text}">profile</text>
    <text x="${rightX + 86}" y="52" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(topLabel)}</text>
    <text x="${W - 36}" y="52" text-anchor="end" font-size="12" font-weight="700" fill="${theme.muted}">${esc(config.organization || "")}</text>
    <line x1="${rightX}" y1="66" x2="${W - 36}" y2="66" stroke="${theme.border}" stroke-width="1"/>
  </g>

  <!-- 5x7 pixel font name grid -->
  <g>
    ${nameRects.join("\n    ")}
    <g class="rnd-layer">
      ${randRects.join("\n      ")}
    </g>
    <g clip-path="url(#${sheenClipId})">
      <rect class="sheen-bar" x="${(nx0 - 110).toFixed(1)}" y="${(ny0 - 10).toFixed(1)}" width="110" height="${(gridH + 20).toFixed(1)}" fill="url(#${sheenGradId})" transform="skewX(-18)"/>
    </g>
  </g>

  <!-- Full name, Role & Meta -->
  <line x1="${rightX}" y1="286" x2="${W - 36}" y2="286" stroke="${theme.border}" stroke-width="1"/>
  <text x="${rightX}" y="318" font-size="19" font-weight="700" fill="${theme.text}">${esc(fullNameText)}</text>
  <text x="${rightX}" y="348" font-size="14.5" font-weight="400" fill="${theme.muted}">${esc(roleText)}</text>
  <g transform="translate(${rightX}, 378)">
    <rect x="0" y="-9" width="9" height="9" rx="2.5" fill="${theme.accent}"/>
    <text x="18" y="0" font-size="13" font-weight="700" fill="${theme.text}">${esc(metaText)}</text>
  </g>`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${fullNameText} — GitHub Profile Header`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 2: About (`git log --graph`)
// ---------------------------------------------------------------------------

async function renderAbout(mode) {
  const theme = config.theme[mode];
  const W = 1280;
  const commits = config.commits || [];
  const rowH = 48;
  const startY = 92;
  const H = startY + commits.length * rowH + 28;
  const padX = 36;
  const branchX = 52;
  const lineTop = startY - 4;
  const lineBot = startY + (commits.length - 1) * rowH - 4;
  const lineLen = Math.max(1, lineBot - lineTop);

  const fontTexts = [
    "about",
    "git log --graph --oneline",
    `main · ${commits.length} commits`,
    "(HEAD -> main)",
  ];
  const rows = [];
  const animCss = [];

  commits.forEach((c, idx) => {
    const hash = shortHash(`${c.message}:${c.date}`);
    const y = startY + idx * rowH;
    const isHead = idx === 0;
    const headTag = isHead ? "(HEAD -> main) " : "";
    const msgX = isHead ? 268 : 148;

    fontTexts.push(hash, c.message, c.date);

    const s = (4 + idx * 3.0).toFixed(1);
    const e = (9 + idx * 3.0).toFixed(1);
    animCss.push(`
    @keyframes cmt${idx} {
      0%, ${s}% { opacity: 0; transform: translateX(-10px); }
      ${e}%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(0); }
    }
    .cmt-${idx} { animation: cmt${idx} 12.5s ease-out infinite; }`);

    const nodeFill = isHead ? theme.accent : theme.card;
    const nodeStroke = isHead ? theme.accent : theme.squares[3];
    const nodeSize = isHead ? 12 : 10;

    rows.push(`
    <g class="cmt cmt-${idx}">
      <rect x="${(branchX - nodeSize / 2).toFixed(1)}" y="${(y - 4 - nodeSize / 2).toFixed(1)}" width="${nodeSize}" height="${nodeSize}" rx="${isHead ? 3 : 2.5}" fill="${nodeFill}" stroke="${nodeStroke}" stroke-width="2.2"/>
      <text x="80" y="${y}" font-size="13.5" font-weight="700" fill="${theme.accent}">${hash}</text>
      ${isHead ? `<text x="148" y="${y}" font-size="13" font-weight="700" fill="${theme.squares[3]}">${esc(headTag)}</text>` : ""}
      <text x="${msgX}" y="${y}" font-size="14" font-weight="${isHead ? 700 : 400}" fill="${theme.text}">${esc(c.message)}</text>
      <text x="${W - padX}" y="${y}" text-anchor="end" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(c.date)}</text>
    </g>`);
  });

  const extraCss = `
    .cmt { opacity: 1; transform: none; }
    .branch-line { stroke-dasharray: ${lineLen}; stroke-dashoffset: 0; animation: branchDraw 12.5s ease-out infinite; }
    @keyframes branchDraw {
      0%, 3% { stroke-dashoffset: ${lineLen}; }
      26%, 88% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    ${animCss.join("")}
  `;

  const fontCss = await fontFaceCss(fontTexts);
  const body = `
${headerBar({
  width: W,
  section: "about",
  command: "git log --graph --oneline",
  rightText: `main · ${commits.length} commits`,
  theme,
})}
  <line class="branch-line" x1="${branchX}" y1="${lineTop}" x2="${branchX}" y2="${lineBot}" stroke="${theme.squares[2]}" stroke-width="2.4" stroke-linecap="round"/>
  ${rows.join("\n")}
`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — About (git log)`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 3: Stack (1280 wide, 8 tiles/row)
// ---------------------------------------------------------------------------

async function renderStack(mode) {
  const theme = config.theme[mode];
  const W = 1280;
  const padX = 36;
  const items = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rowsCount = Math.ceil(items.length / cols);
  const gap = 14;
  const innerW = W - padX * 2;
  const tileW = (innerW - (cols - 1) * gap) / cols;
  const tileH = 104;
  const startY = 74;
  const H = startY + rowsCount * tileH + (rowsCount - 1) * gap + 32;

  const fontTexts = ["stack", "ls ~/stack | wc -l", String(items.length)];
  const tiles = [];
  const animCss = [];

  items.forEach((item, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const cx = x + tileW / 2;
    const cy = y + tileH / 2;

    fontTexts.push(item.name);

    const s = (3 + idx * 1.15).toFixed(2);
    const e = (7.2 + idx * 1.15).toFixed(2);
    animCss.push(`
    @keyframes stk${idx} {
      0%, ${s}% { opacity: 0; transform: scaleX(0.08); }
      ${e}%, 88% { opacity: 1; transform: scaleX(1); }
      95%, 100% { opacity: 0; transform: scaleX(0.08); }
    }
    .stk-${idx} { animation: stk${idx} 11.8s cubic-bezier(0.22, 1, 0.36, 1) infinite; transform-origin: ${cx.toFixed(1)}px ${cy.toFixed(1)}px; }`);

    const iconSize = 32;
    const ix = cx - iconSize / 2;
    const iy = y + 22;

    tiles.push(`
    <g class="stk stk-${idx}">
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${tileW.toFixed(1)}" height="${tileH}" rx="10" fill="${theme.cardAlt}" stroke="${theme.border}" stroke-width="1.2"/>
      <rect x="${(x + 10).toFixed(1)}" y="${(y + 10).toFixed(1)}" width="5" height="5" rx="1.2" fill="${theme.squares[Math.min(4, 1 + ((r + c) % 4))]}"/>
      <g transform="translate(${ix.toFixed(1)}, ${iy.toFixed(1)}) scale(${(iconSize / 24).toFixed(4)})">
        ${getIconSvgInner(item.icon, theme.text)}
      </g>
      <text x="${cx.toFixed(1)}" y="${(y + 82).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.muted}">${esc(item.name)}</text>
    </g>`);
  });

  const extraCss = `
    .stk { opacity: 1; transform: none; }
    ${animCss.join("")}
  `;

  const fontCss = await fontFaceCss(fontTexts);
  const body = `
${headerBar({
  width: W,
  section: "stack",
  command: "ls ~/stack | wc -l",
  rightText: String(items.length),
  theme,
})}
  ${tiles.join("\n")}
`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — Tech Stack`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 4: Stats (630 x 356, half width, log-scale towers)
// ---------------------------------------------------------------------------

async function renderStats(mode) {
  const theme = config.theme[mode];
  const W = 630;
  const H = 356;
  const padX = 32;
  const stats = ghData.stats || {};
  const metrics = [
    { key: "Commits", value: stats.commits || 0 },
    { key: "PRs", value: stats.prs || 0 },
    { key: "Issues", value: stats.issues || 0 },
    { key: "Stars", value: stats.stars || 0 },
    { key: "Repos", value: stats.repos || 0 },
  ];

  const maxBlocks = 10;
  const maxVal = Math.max(25, ...metrics.map((m) => m.value));
  const logDenom = Math.log10(maxVal + 1);

  const areaW = W - padX * 2;
  const colW = areaW / metrics.length;
  const blockW = 70;
  const blockH = 14;
  const blockGap = 4;
  const baseLineY = 278;

  const fontTexts = [
    "stats",
    "public activity",
    "Sample data",
    `followers: ${fmtNum(ghData.followers)}  ·  total stars: ${fmtNum(stats.stars)}`,
  ];

  const towerSvgs = [];
  const animCss = [];

  metrics.forEach((m, mi) => {
    const blocks =
      m.value <= 0
        ? 1
        : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / logDenom) * maxBlocks)));

    const cx = padX + colW * mi + colW / 2;
    const bx = cx - blockW / 2;
    const valStr = fmtNum(m.value);
    fontTexts.push(m.key, valStr);

    const blocksOut = [];
    for (let b = 0; b < blocks; b++) {
      const by = baseLineY - (b + 1) * blockH - b * blockGap;
      const shadeIdx = Math.min(
        4,
        1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.99)
      );
      const s = (4 + mi * 2.2 + b * 0.9).toFixed(2);
      const e = (8.5 + mi * 2.2 + b * 0.9).toFixed(2);
      const cls = `blk-${mi}-${b}`;
      animCss.push(`
      @keyframes k${mi}_${b} {
        0%, ${s}% { opacity: 0; transform: translateY(-22px); }
        ${e}%, 88% { opacity: 1; transform: translateY(0); }
        95%, 100% { opacity: 0; transform: translateY(0); }
      }
      .${cls} { animation: k${mi}_${b} 11.4s cubic-bezier(0.22, 1, 0.36, 1) infinite; }`);
      blocksOut.push(
        `<rect class="blk ${cls}" x="${bx.toFixed(1)}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[shadeIdx]}"/>`
      );
    }

    const topY = baseLineY - blocks * blockH - (blocks - 1) * blockGap - 14;
    const numS = (7 + mi * 2.2 + blocks * 0.9).toFixed(2);
    const numE = (11 + mi * 2.2 + blocks * 0.9).toFixed(2);
    animCss.push(`
    @keyframes kn${mi} {
      0%, ${numS}% { opacity: 0; transform: translateY(6px); }
      ${numE}%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(0); }
    }
    .num-${mi} { animation: kn${mi} 11.4s ease-out infinite; }`);

    towerSvgs.push(`
    <g>
      ${blocksOut.join("\n      ")}
      <text class="blk num-${mi}" x="${cx.toFixed(1)}" y="${topY}" text-anchor="middle" font-size="18" font-weight="700" fill="${theme.text}">${esc(valStr)}</text>
      <text x="${cx.toFixed(1)}" y="${baseLineY + 24}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${theme.muted}">${esc(m.key)}</text>
    </g>`);
  });

  const extraCss = `
    .blk { opacity: 1; transform: none; }
    ${animCss.join("")}
  `;

  const footerNote = `followers: ${fmtNum(ghData.followers)}  ·  public repos: ${fmtNum(stats.repos)}  ·  log scale`;
  fontTexts.push(footerNote);
  const fontCss = await fontFaceCss(fontTexts);

  const body = `
${headerBar({
  width: W,
  section: "stats",
  command: "public activity",
  isSample: Boolean(ghData.isSample),
  theme,
  padX,
})}
  <line x1="${padX}" y1="${baseLineY + 4}" x2="${W - padX}" y2="${baseLineY + 4}" stroke="${theme.borderStrong}" stroke-width="1.2"/>
  ${towerSvgs.join("\n")}
  <line x1="${padX}" y1="316" x2="${W - padX}" y2="316" stroke="${theme.border}" stroke-width="1"/>
  <text x="${padX}" y="338" font-size="11.5" font-weight="400" fill="${theme.muted}">${esc(footerNote)}</text>
`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — GitHub Stats`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 5: Languages (630 x 356, half width, 10x10 = 100 squares)
// ---------------------------------------------------------------------------

function allocateHundred(rawLangs) {
  const valid = (rawLangs || []).filter((l) => l.size > 0);
  if (!valid.length) return [{ name: "Code", pct: 100 }];

  const top = valid.slice(0, 5);
  const restSize = valid.slice(5).reduce((s, l) => s + l.size, 0);
  const entries = restSize > 0 ? [...top, { name: "Other", size: restSize }] : top;
  const total = entries.reduce((s, l) => s + l.size, 0);

  const raw = entries.map((e, i) => {
    const exact = (e.size / total) * 100;
    const floor = Math.floor(exact);
    return { name: e.name, floor, rem: exact - floor, idx: i };
  });

  let used = raw.reduce((s, r) => s + r.floor, 0);
  const sorted = [...raw].sort((a, b) => b.rem - a.rem);
  for (let i = 0; used < 100; i = (i + 1) % sorted.length) {
    sorted[i].floor += 1;
    used += 1;
  }

  return raw
    .filter((r) => r.floor > 0)
    .map((r) => ({ name: r.name, pct: r.floor }));
}

async function renderLanguages(mode) {
  const theme = config.theme[mode];
  const W = 630;
  const H = 356;
  const padX = 32;
  const langs = allocateHundred(ghData.languages);
  const palette = theme.langPalette;

  // Build 100 cells
  const cells = [];
  langs.forEach((l, li) => {
    for (let k = 0; k < l.pct; k++) {
      cells.push({ color: palette[li % palette.length], li });
    }
  });
  while (cells.length < 100) cells.push({ color: theme.squares[0], li: -1 });

  const gx0 = padX;
  const gy0 = 76;
  const sq = 19;
  const gap = 3.6;
  const pitch = sq + gap;

  const gridSvgs = [];
  const waveCss = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gx0 + c * pitch;
    const y = gy0 + r * pitch;
    const band = Math.floor(i / 4); // 0..24
    gridSvgs.push(
      `<rect class="lg lg-${band}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sq}" height="${sq}" rx="3.5" fill="${cells[i].color}"/>`
    );
  }
  for (let b = 0; b <= 24; b++) {
    const s = (3 + b * 0.72).toFixed(2);
    const e = (6.2 + b * 0.72).toFixed(2);
    waveCss.push(`
    @keyframes lwk${b} {
      0%, ${s}% { opacity: 0.1; transform: scale(0.75); }
      ${e}%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.1; transform: scale(0.75); }
    }
    .lg-${b} { animation: lwk${b} 12.2s ease-out infinite; transform-box: fill-box; transform-origin: center; }`);
  }

  const lx = gx0 + 10 * pitch + 32;
  const lw = W - padX - lx;
  const legendSvgs = [];
  const fontTexts = [
    "languages",
    "1 square = 1%",
    "Sample data",
    "based on public repositories by byte size",
    "sample breakdown until GitHub Actions runs",
  ];

  langs.forEach((l, idx) => {
    const y = gy0 + 16 + idx * 34;
    const pctText = `${l.pct}%`;
    fontTexts.push(l.name, pctText);
    const s = (6 + idx * 2.4).toFixed(2);
    const e = (10 + idx * 2.4).toFixed(2);
    waveCss.push(`
    @keyframes leg${idx} {
      0%, ${s}% { opacity: 0; transform: translateX(8px); }
      ${e}%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(0); }
    }
    .leg-${idx} { animation: leg${idx} 12.2s ease-out infinite; }`);

    legendSvgs.push(`
    <g class="lg leg-${idx}">
      <rect x="${lx}" y="${y - 11}" width="13" height="13" rx="3" fill="${palette[idx % palette.length]}"/>
      <text x="${lx + 24}" y="${y}" font-size="14" font-weight="700" fill="${theme.text}">${esc(l.name)}</text>
      <text x="${(lx + lw).toFixed(1)}" y="${y}" text-anchor="end" font-size="14" font-weight="700" fill="${theme.muted}">${pctText}</text>
      <line x1="${lx}" y1="${y + 11}" x2="${(lx + lw).toFixed(1)}" y2="${y + 11}" stroke="${theme.border}" stroke-width="1"/>
    </g>`);
  });

  const footerNote = ghData.isSample
    ? "sample breakdown until GitHub Actions runs"
    : "based on public repositories by byte size";

  const extraCss = `
    .lg { opacity: 1; transform: none; }
    ${waveCss.join("")}
  `;

  const fontCss = await fontFaceCss(fontTexts);
  const body = `
${headerBar({
  width: W,
  section: "languages",
  command: "1 square = 1%",
  isSample: Boolean(ghData.isSample),
  theme,
  padX,
})}
  <g>${gridSvgs.join("\n  ")}</g>
  <g>${legendSvgs.join("\n  ")}</g>
  <line x1="${padX}" y1="316" x2="${W - padX}" y2="316" stroke="${theme.border}" stroke-width="1"/>
  <text x="${padX}" y="338" font-size="11.5" font-weight="400" fill="${theme.muted}">${esc(footerNote)}</text>
`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — Languages`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 6: Streak (1280 x 304)
// ---------------------------------------------------------------------------

async function renderStreak(mode) {
  const theme = config.theme[mode];
  const W = 1280;
  const H = 336;
  const padX = 36;
  const cal = computeCalendarStats(ghData.calendar || { weeks: [] });
  const weeks = (ghData.calendar?.weeks || []).slice(-53);

  const cell = 12.2;
  const gap = 3.0;
  const pitch = cell + gap; // 15.2
  const gx0 = padX + 30;
  const gy0 = 114;

  const fontTexts = [
    "streak",
    "contribution calendar",
    "Sample data",
    "Less",
    "More",
    "Total contributions",
    "Current streak",
    "Longest streak",
    "days",
    "day",
    "Mon",
    "Wed",
    "Fri",
    "■ highlighted squares = longest streak",
  ];

  // Month labels
  const monthSvgs = [];
  let lastMonth = "";
  weeks.forEach((w, wi) => {
    const m = formatMonthShort(w.firstDay);
    if (m && m !== lastMonth && wi < weeks.length - 1) {
      lastMonth = m;
      fontTexts.push(m);
      monthSvgs.push(
        `<text x="${(gx0 + wi * pitch).toFixed(1)}" y="${gy0 - 12}" font-size="11" font-weight="400" fill="${theme.muted}">${m}</text>`
      );
    }
  });

  // Weekday labels
  const dayLabels = [
    { row: 1, label: "Mon" },
    { row: 3, label: "Wed" },
    { row: 5, label: "Fri" },
  ]
    .map(
      (d) =>
        `<text x="${padX}" y="${(gy0 + d.row * pitch + 10).toFixed(1)}" font-size="10.5" font-weight="400" fill="${theme.muted}">${d.label}</text>`
    )
    .join("");

  // Grid cells + longest streak day-by-day highlight
  const cells = [];
  const streakOverlay = [];
  const cssParts = [];
  const streakLen = cal.longest.length;

  weeks.forEach((w, wi) => {
    const band = Math.floor(wi / 3); // 0..17
    for (const d of w.days || []) {
      const wd = d.weekday ?? 0;
      const x = (gx0 + wi * pitch).toFixed(1);
      const y = (gy0 + wd * pitch).toFixed(1);
      const fill = theme.squares[Math.min(4, Math.max(0, d.level || 0))];
      cells.push(
        `<rect class="cal cal-${band}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.6" fill="${fill}"/>`
      );
      if (cal.longestDates.has(d.date)) {
        const ord = cal.longestDates.get(d.date);
        const step = Math.min(28, 22) / Math.max(1, streakLen);
        const s = (21 + ord * step).toFixed(2);
        const e = (23.2 + ord * step).toFixed(2);
        const strokeCol = mode === "dark" ? "#FBF3EC" : "#1E0B0C";
        const hiCol = mode === "dark" ? "#FF5A5E" : "#E1141A";
        cssParts.push(`
        @keyframes stday${ord} {
          0%, ${s}% { opacity: 0; }
          ${e}%, 88% { opacity: 1; }
          95%, 100% { opacity: 0; }
        }
        .std-${ord} { animation: stday${ord} 13s ease-out infinite; }`);
        streakOverlay.push(
          `<rect class="st-ov std-${ord}" x="${(Number(x) - 0.6).toFixed(1)}" y="${(Number(y) - 0.6).toFixed(1)}" width="${(cell + 1.2).toFixed(1)}" height="${(cell + 1.2).toFixed(1)}" rx="3" fill="${hiCol}" stroke="${strokeCol}" stroke-width="1.2"/>`
        );
      }
    }
  });

  const maxWeekBand = Math.floor((weeks.length - 1) / 3);
  for (let b = 0; b <= maxWeekBand; b++) {
    const s = (2.5 + b * 0.95).toFixed(2);
    const e = (6 + b * 0.95).toFixed(2);
    cssParts.push(`
    @keyframes calk${b} {
      0%, ${s}% { opacity: 0.1; }
      ${e}%, 88% { opacity: 1; }
      95%, 100% { opacity: 0.1; }
    }
    .cal-${b} { animation: calk${b} 13s ease-out infinite; }`);
  }

  // Right stats panel
  const divX = gx0 + 53 * pitch + 20;
  const rx = divX + 26;

  const totalStr = fmtNum(cal.total);
  const totalRange =
    cal.rangeStart && cal.rangeEnd
      ? `${formatMonthYear(cal.rangeStart)} – ${formatMonthYear(cal.rangeEnd)}`
      : "";
  const curStr = `${cal.current.length} ${cal.current.length === 1 ? "day" : "days"}`;
  const curRange =
    cal.current.length > 0
      ? `${formatShortDate(cal.current.start)} – ${formatShortDate(cal.current.end)}`
      : "No active streak today";
  const longStr = `${cal.longest.length} ${cal.longest.length === 1 ? "day" : "days"}`;
  const longRange =
    cal.longest.length > 0
      ? `${formatShortDate(cal.longest.start)} – ${formatShortDate(cal.longest.end)}`
      : "No streak recorded";

  fontTexts.push(totalStr, totalRange, curStr, curRange, longStr, longRange);

  const legendX = gx0 + 53 * pitch - 144;
  const legendY = gy0 + 7 * pitch + 34;
  const legendSwatches = theme.squares
    .map(
      (col, i) =>
        `<rect x="${legendX + 38 + i * 15}" y="${legendY - 10}" width="11" height="11" rx="2.2" fill="${col}"/>`
    )
    .join("");

  const extraCss = `
    .cal, .st-ov { opacity: 1; }
    ${cssParts.join("")}
  `;
  const fontCss = await fontFaceCss(fontTexts);

  const body = `
${headerBar({
  width: W,
  section: "streak",
  command: "contribution calendar",
  isSample: Boolean(ghData.isSample),
  theme,
  padX,
})}
  <!-- Month & weekday labels -->
  <g>${monthSvgs.join("")}${dayLabels}</g>

  <!-- 53x7 Contribution Graph -->
  <g>
    ${cells.join("\n    ")}
    ${streakOverlay.join("\n    ")}
  </g>

  <!-- Bottom info / Legend -->
  <text x="${gx0}" y="${legendY}" font-size="11.5" font-weight="400" fill="${theme.muted}">■ highlighted squares = longest streak</text>
  <g>
    <text x="${legendX}" y="${legendY}" font-size="11" font-weight="400" fill="${theme.muted}">Less</text>
    ${legendSwatches}
    <text x="${legendX + 118}" y="${legendY}" font-size="11" font-weight="400" fill="${theme.muted}">More</text>
  </g>

  <!-- Right Streak Summary -->
  <line x1="${divX.toFixed(1)}" y1="74" x2="${divX.toFixed(1)}" y2="${H - 28}" stroke="${theme.border}" stroke-width="1"/>

  <g transform="translate(${rx.toFixed(1)}, 102)">
    <text x="0" y="0" font-size="11.5" font-weight="700" fill="${theme.muted}">Total contributions</text>
    <text x="0" y="29" font-size="25" font-weight="700" fill="${theme.text}">${esc(totalStr)}</text>
    <text x="0" y="48" font-size="11" font-weight="400" fill="${theme.muted}">${esc(totalRange)}</text>
  </g>

  <line x1="${rx.toFixed(1)}" y1="168" x2="${W - padX}" y2="168" stroke="${theme.border}" stroke-width="1"/>

  <g transform="translate(${rx.toFixed(1)}, 192)">
    <text x="0" y="0" font-size="11.5" font-weight="700" fill="${theme.muted}">Current streak</text>
    <text x="0" y="26" font-size="21" font-weight="700" fill="${theme.text}">${esc(curStr)}</text>
    <text x="0" y="44" font-size="11" font-weight="400" fill="${theme.muted}">${esc(curRange)}</text>
  </g>

  <line x1="${rx.toFixed(1)}" y1="252" x2="${W - padX}" y2="252" stroke="${theme.border}" stroke-width="1"/>

  <g transform="translate(${rx.toFixed(1)}, 276)">
    <rect x="0" y="-10" width="8" height="8" rx="2" fill="${theme.accent}"/>
    <text x="14" y="-2" font-size="11.5" font-weight="700" fill="${theme.accent}">Longest streak</text>
    <text x="0" y="22" font-size="21" font-weight="700" fill="${theme.accent}">${esc(longStr)}</text>
    <text x="0" y="40" font-size="11" font-weight="400" fill="${theme.muted}">${esc(longRange)}</text>
  </g>
`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — Contribution Streak`,
    theme,
    fontCss,
    extraCss,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 7: Projects Header (1280 x 68)
// ---------------------------------------------------------------------------

async function renderProjectsHeader(mode) {
  const theme = config.theme[mode];
  const W = 1280;
  const H = 68;
  const count = (config.projects || []).slice(0, 4).length;
  const rightText = `${count} selected · click any card ↗`;
  const fontCss = await fontFaceCss([
    "projects",
    "featured builds & live sites",
    rightText,
  ]);
  const extraCss = `
    .sq-pulse { animation: sqp 12s ease-in-out infinite; }
    @keyframes sqp {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.45; }
    }
  `;
  const body = `
  <rect class="sq-pulse" x="36" y="29" width="10" height="10" rx="2.2" fill="${theme.accent}"/>
  <text x="54" y="39" font-size="14" font-weight="700" fill="${theme.text}">projects</text>
  <text x="136" y="39" font-size="12.5" font-weight="400" fill="${theme.muted}">featured builds &amp; live sites</text>
  <text x="${W - 36}" y="39" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.muted}">${esc(rightText)}</text>`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${config.fullName} — Projects`,
    theme,
    fontCss,
    extraCss,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// Cards 8a-8d: Project Cards (630 x 204, half width)
// ---------------------------------------------------------------------------

async function renderProjectCard(mode, proj, idx) {
  const theme = config.theme[mode];
  const W = 630;
  const H = 204;
  const padX = 28;
  const descLines = wrapText(proj.description, 62, 3);
  const tags = (proj.tags || []).slice(0, 3);

  const fontTexts = [proj.name, proj.language, "↗", ...descLines, ...tags];
  const fontCss = await fontFaceCss(fontTexts);

  const delay = (idx * 2.5).toFixed(1);
  const end = (idx * 2.5 + 8).toFixed(1);
  const extraCss = `
    .p-inner { opacity: 1; transform: none; animation: prj${idx} 12s ease-out infinite; }
    @keyframes prj${idx} {
      0%, ${delay}% { opacity: 0.15; transform: translateY(6px); }
      ${end}%, 89% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0.15; transform: translateY(0); }
    }
  `;

  // Mini 3x2 decorative contribution squares beside title
  const miniSquares = [1, 2, 3, 4].map((lv, k) => {
    const mx = W - padX - 46 + k * 7;
    return `<rect x="${mx}" y="30" width="5" height="5" rx="1.2" fill="${theme.squares[lv]}"/>`;
  });

  // Tag pills right-aligned along bottom row
  let curRight = W - padX;
  const tagSvgs = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i];
    const pw = Math.max(58, t.length * 7.6 + 22);
    curRight -= pw;
    tagSvgs.push(`
    <rect x="${curRight.toFixed(1)}" y="150" width="${pw.toFixed(1)}" height="24" rx="6" fill="${theme.cardAlt}" stroke="${theme.border}" stroke-width="1"/>
    <text x="${(curRight + pw / 2).toFixed(1)}" y="166" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.muted}">${esc(t)}</text>`);
    curRight -= 8;
  }

  const descSvgs = descLines
    .map(
      (line, li) =>
        `<text x="${padX}" y="${82 + li * 21}" font-size="13.2" font-weight="400" fill="${theme.muted}">${esc(line)}</text>`
    )
    .join("\n    ");

  const langDotColor = proj.languageColor || theme.accent;

  const body = `
  <g class="p-inner">
    <rect x="${padX}" y="27" width="11" height="11" rx="2.6" fill="${theme.accent}"/>
    <text x="${padX + 20}" y="38" font-size="18.5" font-weight="700" fill="${theme.text}">${esc(proj.name)}</text>
    ${miniSquares.join("")}
    <text x="${W - padX}" y="38" text-anchor="end" font-size="16" font-weight="700" fill="${theme.muted}">↗</text>

    <line x1="${padX}" y1="54" x2="${W - padX}" y2="54" stroke="${theme.border}" stroke-width="1"/>
    ${descSvgs}

    <line x1="${padX}" y1="138" x2="${W - padX}" y2="138" stroke="${theme.border}" stroke-width="1"/>
    <rect x="${padX}" y="157" width="10" height="10" rx="2.5" fill="${langDotColor}"/>
    <text x="${padX + 18}" y="166" font-size="12.5" font-weight="700" fill="${theme.text}">${esc(proj.language)}</text>
    ${tagSvgs.join("")}
  </g>`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${proj.name} — ${proj.description}`,
    theme,
    fontCss,
    extraCss,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// Cards 9a-9d: Link Buttons (300 x 84, 23% width)
// ---------------------------------------------------------------------------

async function renderLinkCard(mode, link, idx) {
  const theme = config.theme[mode];
  const W = 300;
  const H = 84;
  const fontCss = await fontFaceCss([link.label, link.handle, "↗"]);
  const s = (idx * 3.0).toFixed(1);
  const e = (idx * 3.0 + 9).toFixed(1);
  const extraCss = `
    .lnk-inner { opacity: 1; animation: lnk${idx} 12s ease-out infinite; }
    @keyframes lnk${idx} {
      0%, ${s}% { opacity: 0.2; transform: translateY(4px); }
      ${e}%, 89% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0.2; transform: translateY(0); }
    }
  `;

  const body = `
  <g class="lnk-inner">
    <rect x="16" y="18" width="48" height="48" rx="10" fill="${theme.cardAlt}" stroke="${theme.border}" stroke-width="1.2"/>
    <g transform="translate(28, 30) scale(1)">
      ${getIconSvgInner(link.icon, theme.accent)}
    </g>
    <text x="78" y="38" font-size="15" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
    <text x="78" y="57" font-size="11.5" font-weight="400" fill="${theme.muted}">${esc(link.handle)}</text>
    <text x="${W - 18}" y="47" text-anchor="end" font-size="14" font-weight="700" fill="${theme.muted}">↗</text>
  </g>`;

  return cardWrapper({
    width: W,
    height: H,
    title: `${link.label} (${link.handle})`,
    theme,
    fontCss,
    extraCss,
    body,
    radius: 13,
  });
}

// ---------------------------------------------------------------------------
// Card 10: Footer (`git push origin main`)
// ---------------------------------------------------------------------------

async function renderFooter(mode) {
  const theme = config.theme[mode];
  const W = 1280;
  const H = 124;
  const padX = 36;
  const barCount = 48;
  const barW = W - padX * 2;
  const gap = 5.5;
  const sq = (barW - (barCount - 1) * gap) / barCount;
  const barY = 56;

  const rects = [];
  const cssParts = [];
  for (let i = 0; i < barCount; i++) {
    const x = padX + i * (sq + gap);
    const ratio = i / (barCount - 1);
    const lvl = ratio < 0.25 ? 1 : ratio < 0.55 ? 2 : ratio < 0.85 ? 3 : 4;
    const s = (6 + i * 0.72).toFixed(2);
    const e = (9 + i * 0.72).toFixed(2);
    cssParts.push(`
    @keyframes fbk${i} {
      0%, ${s}% { fill: ${theme.squares[0]}; }
      ${e}%, 88% { fill: ${theme.squares[lvl]}; }
      95%, 100% { fill: ${theme.squares[0]}; }
    }
    .fb-${i} { animation: fbk${i} 12s linear infinite; fill: ${theme.squares[lvl]}; }`);
    rects.push(
      `<rect class="fb-${i}" x="${x.toFixed(1)}" y="${barY}" width="${sq.toFixed(1)}" height="16" rx="3.2"/>`
    );
  }

  const extraCss = `
    .done-msg { opacity: 1; animation: doneShow 12s ease-out infinite; }
    @keyframes doneShow {
      0%, 42% { opacity: 0; transform: translateY(4px); }
      46%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; }
    }
    .cursor-blink { opacity: 1; animation: curBlink 1.1s steps(1) infinite; }
    @keyframes curBlink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    ${cssParts.join("")}
  `;

  const rightRepo = `${config.username}/${config.username}`;
  const fontCss = await fontFaceCss([
    "$ git push origin main",
    "Everything up-to-date",
    "updated daily via github actions",
    rightRepo,
  ]);

  const body = `
  <g>
    <text x="${padX}" y="38" font-size="14.5" font-weight="700" fill="${theme.accent}">$</text>
    <text x="${padX + 18}" y="38" font-size="14.5" font-weight="700" fill="${theme.text}">git push origin main</text>
    <rect class="cursor-blink" x="${padX + 196}" y="25" width="9" height="15" rx="1.8" fill="${theme.accent}"/>
    <text x="${W - padX}" y="38" text-anchor="end" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(rightRepo)}</text>
  </g>
  <g>${rects.join("")}</g>
  <g class="done-msg">
    <rect x="${padX}" y="89" width="9" height="9" rx="2" fill="${theme.accent}"/>
    <text x="${padX + 17}" y="98" font-size="13.5" font-weight="700" fill="${theme.text}">Everything up-to-date</text>
  </g>
  <text x="${W - padX}" y="98" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">updated daily via github actions</text>`;

  return cardWrapper({
    width: W,
    height: H,
    title: "git push origin main — Everything up-to-date",
    theme,
    fontCss,
    extraCss,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// README.md generator
// ---------------------------------------------------------------------------

function pictureTag(name, width, alt) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="./profile/cards/${name}-dark.svg" width="${width}"></picture>`;
}

function buildReadme() {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const projRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, off) => {
      const idx = i + off + 1;
      return `<a href="${esc(p.url)}">${pictureTag(`project-${idx}`, "49%", `${p.name} — ${p.description}`)}</a>`;
    });
    projRows.push(`<p align="center">\n  ${pair.join("&nbsp;\n  ")}\n</p>`);
  }

  const linkRow = links
    .map(
      (l, i) =>
        `<a href="${esc(l.url)}">${pictureTag(`link-${i + 1}`, "23%", `${l.label} (${l.handle})`)}</a>`
    )
    .join("&nbsp;\n  ");

  return `<p align="center">
  ${pictureTag("header", "100%", `${config.fullName} — ${config.role}`)}
</p>

<p align="center">
  ${pictureTag("about", "100%", `About ${config.fullName} as a git log`)}
</p>

<p align="center">
  ${pictureTag("stack", "100%", `Tech stack: ${(config.stack || []).map((s) => s.name).join(", ")}`)}
</p>

<p align="center">
  ${pictureTag("stats", "49%", `${config.fullName} GitHub stats`)}&nbsp;
  ${pictureTag("languages", "49%", `${config.fullName} top languages`)}
</p>

<p align="center">
  ${pictureTag("streak", "100%", `${config.fullName} contribution calendar and streak`)}
</p>

<p align="center">
  ${pictureTag("projects-header", "100%", "Featured projects")}
</p>

${projRows.join("\n\n")}

<p align="center">
  ${linkRow}
</p>

<p align="center">
  ${pictureTag("footer", "100%", "git push origin main — Everything up-to-date")}
</p>
`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

await fs.mkdir(cardsDir, { recursive: true });
const avatar = await loadAvatarGrid();
const written = [];

async function saveCard(name, renderer) {
  for (const mode of ["light", "dark"]) {
    const svg = await renderer(mode);
    const out = path.join(cardsDir, `${name}-${mode}.svg`);
    await fs.writeFile(out, svg, "utf8");
    written.push({ name: `${name}-${mode}.svg`, bytes: Buffer.byteLength(svg) });
  }
}

await saveCard("header", (m) => renderHeader(m, avatar));
await saveCard("about", (m) => renderAbout(m));
await saveCard("stack", (m) => renderStack(m));
await saveCard("stats", (m) => renderStats(m));
await saveCard("languages", (m) => renderLanguages(m));
await saveCard("streak", (m) => renderStreak(m));
await saveCard("projects-header", (m) => renderProjectsHeader(m));

const projects = (config.projects || []).slice(0, 4);
for (let i = 0; i < projects.length; i++) {
  await saveCard(`project-${i + 1}`, (m) => renderProjectCard(m, projects[i], i));
}

const links = (config.links || []).slice(0, 4);
for (let i = 0; i < links.length; i++) {
  await saveCard(`link-${i + 1}`, (m) => renderLinkCard(m, links[i], i));
}

await saveCard("footer", (m) => renderFooter(m));

await fs.writeFile(readmePath, buildReadme(), "utf8");

console.log(
  `Rendered ${written.length} SVG cards (${ghData.isSample ? "SAMPLE DATA" : "LIVE DATA"}) + README.md`
);
for (const w of written) {
  console.log(`  ${w.name.padEnd(28)} ${(w.bytes / 1024).toFixed(1)} KB`);
}
