import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { escapeXml, measure, outline, svg, themes } from "./card-kit.mjs";

export const projects = [
  {
    id: "markdown-table-wrap",
    kind: "Neovim plugin",
    title: "markdown-table-wrap.nvim",
    part: "Lua · Neovim 0.10+ · CJK",
    description: [
      "Wraps Markdown pipe tables: Reader, Inline, Float.",
      "Original source is never auto-rewritten.",
    ],
  },
  {
    id: "plume",
    kind: "Desktop app",
    title: "Plume",
    part: "Rust · libghostty · macOS first",
    description: [
      "Workbench for several coding agents: terminals",
      "outlive the window, and agents hand over work.",
    ],
  },
  {
    id: "dotfiles",
    kind: "Config",
    title: "dotfiles",
    part: "Lua · Shell · chezmoi",
    description: [
      "One ~/.config for both machines: nvim, kitty,",
      "yazi; Hyprland, waybar and rofi on Linux.",
    ],
  },
  {
    id: "anime-horizon",
    kind: "Web app",
    title: "Anime Horizon",
    part: "TypeScript · AniList · live site",
    description: [
      "Seasonal anime guide with AniList data,",
      "a local cache and AI-assisted notes.",
    ],
  },
];

const WIDTH = 420;
const HEIGHT = 190;
const TAB = 32;

/** The official site's tabbed card: a filled label, »more, a slanted edge, square corners, 1px lines. */
export function renderFeaturedCard(project, themeName) {
  const theme = themes[themeName];
  const label = { size: 14, tracking: 0.08 };
  const tabEnd = Math.round(measure(project.kind, label)) + 36;
  const moreEnd = tabEnd + 72;
  const description = project.description
    .map((line, index) =>
      `<text x="22" y="${134 + index * 23}" font-size="14" fill="${theme.ink}">${escapeXml(line)}</text>`)
    .join("\n  ");

  return svg({
    width: WIDTH,
    height: HEIGHT,
    title: project.title,
    description: `${project.kind}. ${project.part}. ${project.description.join(" ")}`,
    content: `<path d="M.5 ${TAB}.5V.5H${moreEnd}L${moreEnd + 12} ${TAB}.5H${WIDTH - 0.5}V${HEIGHT - 0.5}H.5Z" fill="${theme.card}" stroke="${theme.strong}"/>
  <path d="M0 0H${tabEnd}V${TAB}H0Z" fill="${theme.sky}"/>
  <path d="M${tabEnd} ${TAB}.5H${moreEnd + 12}" stroke="${theme.strong}"/>
  ${outline(project.kind, { ...label, x: 18, y: 21, fill: theme.onSky })}
  ${outline("»more", { x: tabEnd + 14, y: 21, size: 14, tracking: 0.04, fill: theme.blue })}
  ${outline(project.title, { x: 22, y: 73, size: 23, tracking: 0.03, fill: theme.blue })}
  <text x="22" y="98" font-size="13" fill="${theme.muted}">${escapeXml(project.part)}</text>
  <path d="M22 111.5H${WIDTH - 22}" stroke="${theme.hair}"/>
  ${description}`,
  });
}

export function generateFeaturedCards(directory = "assets/featured") {
  mkdirSync(directory, { recursive: true });
  for (const project of projects) {
    for (const themeName of Object.keys(themes)) {
      writeFileSync(`${directory}/${project.id}-${themeName}.svg`, renderFeaturedCard(project, themeName));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  generateFeaturedCards();
  console.log("Generated featured project cards in assets/featured.");
}
