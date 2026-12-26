import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { LINE_GAP, adaptiveStyle, adaptiveTheme, measure, outline, svg, themes, verticalOutline } from "./card-kit.mjs";

export const headings = {
  about: "About Me",
  movement: "Current Movement · 現在の楽章",
  projects: "Featured Projects",
  tools: "Languages & Tools",
  activity: "GitHub Activity",
  snake: "Contribution Snake",
  favorites: "Favorite Works",
};

const NAME = "ice345";
const TAGLINE = "Resonance in Code";
const CALL = "響け、コード！";
const FOCUS = ["Systems programming · Neovim", "Open source · Anime discovery"];
const VERSE = ["小さな一歩を、", "確かな響きへ。"];
const VOICES = ["music", "code"];
const picture = readFileSync(new URL("../../assets/banner-picture.jpg", import.meta.url)).toString("base64");

/** The official site's section heading: blue mincho over its own fading reflection. */
export function renderHeading(value, themeName) {
  const theme = themes[themeName];
  const type = { x: 1, size: 25, tracking: 0.1, fill: theme.blue };
  const width = Math.ceil(measure(value, type)) + 4;
  return svg({
    width,
    height: 48,
    title: value,
    content: `<defs><linearGradient id="foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="fade" maskUnits="userSpaceOnUse" x="0" y="34" width="${width}" height="13"><path d="M0 34H${width}V47H0Z" fill="url(#foot)"/></mask></defs>
  <g mask="url(#fade)">${outline(value, { ...type, y: 37, flip: true })}</g>
  ${outline(value, { ...type, y: 30 })}`,
  });
}

function verse({ x, y, size, tracking, fill, drop }) {
  const step = size * 1.75;
  return VERSE.map((line, index) =>
    verticalOutline(line, { x: x - index * step, y: y + index * drop, size, tracking, fill })).join("");
}

/**
 * Name, vertical line, one whole picture in a hairline frame, and the two voices, still apart.
 * The closing line at the foot of the page joins them.
 *
 * The narrow banner for phones is a single file that adapts to both themes: when a reader fixes GitHub to light or
 * dark, GitHub rewrites every <source> whose media names a colour scheme and drops its max-width, so a narrow
 * source per theme would also be shown on wide screens.
 */
export function renderBanner(themeName, { narrow = false } = {}) {
  const theme = narrow ? adaptiveTheme : themes[themeName];
  const width = narrow ? 420 : 840;
  const height = narrow ? 740 : 312;
  const end = narrow ? 250 : 400;
  const frame = narrow
    ? 'x="60.5" y="320.5" width="299" height="414"'
    : 'x="622.5" y="4.5" width="217" height="300"';
  const line = narrow ? 262 : 256;
  const focus = narrow
    ? FOCUS.map((part, index) => outline(part, { x: 1, y: 20 + index * 22, size: 14, tracking: 0.04, fill: theme.blue })).join("")
    : outline(FOCUS.join(" · "), { x: 1, y: 22, size: 14, tracking: 0.03, fill: theme.blue });

  return svg({
    width,
    height,
    style: narrow ? adaptiveStyle : "",
    title: `${NAME} — ${TAGLINE}`,
    description: `${FOCUS.join(" · ")}. ${CALL} ${VERSE.join("")}`,
    content: `<image ${frame} preserveAspectRatio="xMidYMid slice" href="data:image/jpeg;base64,${picture}"/><rect ${frame} fill="none" stroke="${theme.hair}"/>
  ${focus}
  ${outline(NAME, { x: 0, y: narrow ? 128 : 132, size: narrow ? 74 : 92, tracking: narrow ? 0.06 : 0.1, fill: theme.title })}
  ${outline(TAGLINE, { x: 2, y: narrow ? 172 : 184, size: narrow ? 19 : 22, tracking: 0.1, fill: theme.ink })}
  ${narrow
    ? outline(CALL, { x: 2, y: 203, size: 17, tracking: 0.12, fill: theme.muted })
    : outline(CALL, { x: end, y: 184, size: 18, tracking: 0.12, fill: theme.muted, anchor: "end" })}
  <path d="M0 ${line}.5H${end}" stroke="${theme.ink}"/><path d="M0 ${line + LINE_GAP}H${end}" stroke="${theme.control}"/>
  ${VOICES.map((voice, index) => outline(voice, { x: end + 12, y: line + 4.5 + index * LINE_GAP, size: 14, tracking: 0.08, fill: theme.muted })).join("")}
  ${verse(narrow
    ? { x: 398, y: 8, size: 21, tracking: 0.2, drop: 58, fill: theme.ink }
    : { x: 574, y: 6, size: 25, tracking: 0.26, drop: 62, fill: theme.ink })}`,
  });
}

/** distance = 1: the two lines of the banner have become one. */
export function renderClosing(themeName) {
  const theme = themes[themeName];
  const label = { size: 14, tracking: 0.08 };
  const value = VOICES.join(" · ");
  const end = 420 - Math.ceil(measure(value, label)) - 12;
  return svg({
    width: 420,
    height: 24,
    title: "music and code, now on one line",
    content: `<path d="M0 12H${end}" stroke="${theme.ink}" stroke-width="2"/>${outline(value, { ...label, x: 420, y: 16.5, fill: theme.muted, anchor: "end" })}`,
  });
}

export function generatePageArt(directory = "assets") {
  mkdirSync(`${directory}/headings`, { recursive: true });
  writeFileSync(`${directory}/banner-narrow.svg`, renderBanner(null, { narrow: true }));
  for (const themeName of Object.keys(themes)) {
    for (const [id, value] of Object.entries(headings)) {
      writeFileSync(`${directory}/headings/${id}-${themeName}.svg`, renderHeading(value, themeName));
    }
    writeFileSync(`${directory}/banner-${themeName}.svg`, renderBanner(themeName));
    writeFileSync(`${directory}/closing-${themeName}.svg`, renderClosing(themeName));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  generatePageArt();
  console.log("Generated the banner, headings and closing line in assets.");
}
