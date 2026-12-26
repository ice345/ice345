import { readFileSync } from "node:fs";

// Colours of the official リズと青い鳥 site and, for dark mode, its ink-blue night set. Values come from the
// bluebird-design skill: resolve.mjs --line "world=reality light=glass|dusk distance=0.35 density=breath".
export const themes = {
  light: {
    card: "#ffffff",
    glass: "#e9efeb",
    hair: "#dbe5ea",
    strong: "#bfe9f8",
    ink: "#5a5a5a",
    muted: "#666666",
    blue: "#006bca",
    sky: "#6dd6f4",
    onSky: "#ffffff",
    control: "#728aa1",
    title: "#ee86b4",
  },
  dark: {
    card: "#161f2b",
    glass: "#1b2635",
    hair: "#263345",
    strong: "#34455a",
    ink: "#e9eef2",
    muted: "#aebccb",
    blue: "#8fcff0",
    sky: "#5fb4de",
    onSky: "#10161f",
    control: "#647b92",
    title: "#ee86b4",
  },
};

/** Same roles as CSS variables, for one file that follows the reader's colour scheme by itself. */
export const adaptiveTheme = Object.fromEntries(Object.keys(themes.light).map((role) => [role, `var(--${role})`]));
const variables = (theme) => Object.entries(theme).map(([role, value]) => `--${role}:${value}`).join(";");
export const adaptiveStyle =
  `:root{${variables(themes.light)}}@media (prefers-color-scheme:dark){:root{${variables(themes.dark)}}}`;

export const LINE_GAP = 15.6; // (1 − distance 0.35) × 24px

const faces = JSON.parse(readFileSync(new URL("./glyphs.json", import.meta.url), "utf8"));
const round = (value) => Number(value.toFixed(3));

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function glyph(face, char) {
  const found = faces[face].glyphs[char];
  if (!found) {
    throw new Error(`glyphs.json has no "${char}" in ${face}; add it in extract-glyphs.py and run that again`);
  }
  return found;
}

export function measure(value, { size, face = "mincho", tracking = 0 }) {
  const chars = [...String(value)];
  const scale = size / faces[face].unitsPerEm;
  return chars.reduce((sum, char) => sum + glyph(face, char)[0] * scale, 0)
    + tracking * size * Math.max(0, chars.length - 1);
}

/** One line of outlined text; tracking is in em. `flip` mirrors it below the baseline. */
export function outline(value, { x, y, size, fill, face = "mincho", tracking = 0, anchor = "start", flip = false }) {
  const { unitsPerEm } = faces[face];
  const scale = round(size / unitsPerEm * 1000) / 1000;
  const width = measure(value, { size, face, tracking });
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  let advance = 0;
  const paths = [...String(value)].map((char) => {
    const [charWidth, path] = glyph(face, char);
    const at = Math.round(advance);
    advance += charWidth + tracking * unitsPerEm;
    return path ? `<path transform="translate(${at})" d="${path}"/>` : "";
  }).join("");
  return `<g fill="${fill}" transform="translate(${round(left)} ${round(y)}) scale(${scale} ${flip ? scale : -scale})">${paths}</g>`;
}

/** One vertical column, read top to bottom, centred on x and starting at y. */
export function verticalOutline(value, { x, y, size, fill, tracking = 0.28 }) {
  const { unitsPerEm, glyphs, vertical } = faces.mincho;
  const scale = round(size / unitsPerEm * 1000) / 1000;
  return [...value].map((char, index) => {
    const [width, path] = vertical[char] || glyphs[char] || glyph("mincho", char);
    const top = y + index * size * (1 + tracking);
    return `<path fill="${fill}" transform="translate(${round(x - width * scale / 2)} ${round(top + size * 0.88)}) scale(${scale} ${-scale})" d="${path}"/>`;
  }).join("");
}

export function svg({ width, height, title, description = "", style = "", content }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title${description ? " desc" : ""}">
  <title id="title">${escapeXml(title)}</title>${description ? `
  <desc id="desc">${escapeXml(description)}</desc>` : ""}
  <style>${style}text { font-family: "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", Meiryo, -apple-system, "Segoe UI", sans-serif; }</style>
  ${content}
</svg>
`;
}
