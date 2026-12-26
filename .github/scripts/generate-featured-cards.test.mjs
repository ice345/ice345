import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { measure, themes } from "./card-kit.mjs";
import { generateFeaturedCards, projects, renderFeaturedCard } from "./generate-featured-cards.mjs";
import { generatePageArt } from "./generate-page-art.mjs";

const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");

test("the four featured projects are the ones the README links to", () => {
  assert.deepEqual(projects.map(({ id }) => id),
    ["markdown-table-wrap", "plume", "dotfiles", "anime-horizon"]);
  for (const { id } of projects) assert.ok(readme.includes(`./assets/featured/${id}-light.svg`), id);
  assert.doesNotMatch(readme, /anishell|bluebird|discord/i);
});

test("a card carries its project's facts in the colours of its theme", () => {
  const plume = projects.find(({ id }) => id === "plume");
  const dark = renderFeaturedCard(plume, "dark");
  assert.match(dark, /<title id="title">Plume<\/title>/);
  assert.match(dark, /several coding agents/);
  assert.ok(dark.includes(themes.dark.card) && !dark.includes(themes.light.blue));
  for (const { title } of projects) assert.ok(measure(title, { size: 23, tracking: 0.03 }) < 376, title);
});

test("no source mixes a width with a colour scheme, which GitHub breaks for readers with a fixed theme", () => {
  for (const [media] of readme.matchAll(/media="[^"]*"/g)) {
    assert.ok(!(media.includes("width") && media.includes("prefers-color-scheme")), media);
  }
});

test("generation writes every local image the README uses", () => {
  const directory = mkdtempSync(join(tmpdir(), "profile-art-"));
  try {
    generateFeaturedCards(`${directory}/featured`);
    generatePageArt(directory);
    const images = [...readme.matchAll(/"\.\/assets\/([^"]+)"/g)].map(([, path]) => path);
    assert.ok(images.length > 30);
    for (const image of images) assert.ok(existsSync(join(directory, image)), image);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
