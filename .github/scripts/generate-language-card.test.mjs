import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  aggregateLanguages,
  generateCards,
  isIgnored,
  ownLanguages,
  renderCard,
  selectOriginalRepositories,
} from "./generate-language-card.mjs";

const config = JSON.parse(readFileSync(new URL("../profile-config.json", import.meta.url)));

test("frontend bytes are removed before percentages and Other are calculated", () => {
  const entries = aggregateLanguages([
    { JavaScript: 1_000_000, TypeScript: 900_000, Rust: 60, Lua: 30 },
    { Vue: 800_000, Svelte: 700_000, SCSS: 600_000, Python: 5, C: 5 },
  ], config.excludedLanguages, 3);
  assert.deepEqual(entries, [["Rust", 60], ["Lua", 30], ["Other", 10, ["C", "Python"]]]);
  const svg = renderCard(entries, "light");
  assert.match(svg, /Rust 60\.0%, Lua 30\.0%, other 10\.0% \(C, Python\)/);
  assert.match(svg, />Other 10\.0%: C, Python</);
  assert.doesNotMatch(svg, /JavaScript|TypeScript|Vue|Svelte|SCSS/);
});

test("all configured exclusions work even when capitalization differs", () => {
  const frontendOnly = Object.fromEntries(config.excludedLanguages.map(name => [name.toLowerCase(), 100]));
  assert.deepEqual(aggregateLanguages([frontendOnly], config.excludedLanguages), []);
  for (const theme of ["light", "dark"]) {
    const svg = renderCard([], theme);
    assert.match(svg, /No matching language data yet/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
});

test("invalid counts do not corrupt real language totals", () => {
  assert.deepEqual(aggregateLanguages([
    { Rust: 10, Lua: -1, C: NaN, Python: Infinity, Shell: "50" },
    { Rust: 20, Lua: 0 },
  ], []), [["Rust", 30]]);
});

test("forks, archives and the profile repository are excluded; private ones only join on request", () => {
  const repo = { owner: { login: "ice345" }, fork: false, archived: false, private: false };
  const repositories = [
    { ...repo, name: "new-learning-project" },
    { ...repo, name: "Ice345" },
    { ...repo, name: "fork", fork: true },
    { ...repo, name: "archive", archived: true },
    { ...repo, name: "private", private: true },
    { ...repo, name: "someone-elses", owner: { login: "someone-else" } },
  ];
  const names = (options) => selectOriginalRepositories(repositories, "ICE345", options).map(({ name }) => name);
  assert.deepEqual(names(), ["new-learning-project"]);
  assert.deepEqual(names({ includePrivate: true }), ["new-learning-project", "private"]);
});

test("ignored directories match whole path segments", () => {
  assert.ok(isIgnored("nano_os/mirage/duniverse/lwt/src/lwt.ml", config.ignoredDirectories));
  assert.ok(isIgnored("private_dot_config/nvim/local/plugin/init.lua", config.ignoredDirectories));
  assert.ok(!isIgnored("src/target.rs", config.ignoredDirectories));
  assert.ok(!isIgnored("private_dot_config/nvim/lua/init.lua", config.ignoredDirectories));
});

test("bundled code is left out, and files GitHub does not count stay uncounted", () => {
  const files = [
    { path: "lib/main.ml", size: 100 },
    { path: "duniverse/lwt/lwt.ml", size: 9000 },
    { path: "duniverse/lwt/lwt_stubs.c", size: 8000 },
    { path: "docs/reference/kernel.rs", size: 7000 },
    { path: "README", size: 50 },
  ];
  assert.deepEqual(ownLanguages({ OCaml: 9100, C: 8000, Dune: 40 }, files, ["duniverse"]), { OCaml: 100 });
  assert.deepEqual(ownLanguages({ "C++": 30 }, [{ path: "a.cpp", size: 20 }, { path: "a.h", size: 10 }], []), { "C++": 30 });
});

/** A small GitHub: one public project on page two and one private project that only the stats token can see. */
async function generateWith({ statsToken, failOn }) {
  const previous = { fetch: globalThis.fetch, log: console.log, directory: process.cwd(), env: { ...process.env } };
  const directory = mkdtempSync(join(tmpdir(), "profile-cards-test-"));
  const owner = process.env.GITHUB_OWNER || "ice345";
  const project = { name: "brand-new-project", owner: { login: owner }, default_branch: "main", stargazers_count: 3 };
  const secret = { ...project, name: "secret-project", private: true, stargazers_count: 50 };
  const calls = [];
  const logs = [];
  process.env.GITHUB_TOKEN = "public-token";
  delete process.env.PROFILE_STATS_TOKEN;
  if (statsToken) process.env.PROFILE_STATS_TOKEN = statsToken;
  console.log = (line) => logs.push(String(line));
  globalThis.fetch = async (url, { headers }) => {
    const { pathname, searchParams } = new URL(url);
    calls.push({ url: String(url), token: headers.Authorization });
    if (failOn && pathname.includes(failOn)) return new Response("{}", { status: 404 });
    if (pathname === `/users/${owner}/repos` || pathname === "/user/repos") {
      return Response.json(searchParams.get("page") === "1"
        ? Array.from({ length: 100 }, (_, i) => ({ name: `fork-${i}`, fork: true }))
        : pathname === "/user/repos" ? [project, secret] : [project]);
    }
    if (pathname.endsWith("secret-project/languages")) return Response.json({ Rust: 300 });
    if (pathname.endsWith("/languages")) return Response.json({ Lua: 100, TypeScript: 99999 });
    if (pathname.includes("secret-project/git/trees/")) return Response.json({ tree: [{ type: "blob", path: "a.rs", size: 300 }] });
    if (pathname.includes("/git/trees/")) return Response.json({ tree: [{ type: "blob", path: "a.lua", size: 100 }] });
    if (pathname.endsWith("/commits")) return Response.json([{}], {
      headers: { link: '<https://api.github.com/commits?per_page=1&page=7>; rel="last"' },
    });
    if (pathname === "/search/issues") return Response.json({ total_count: 2 });
    throw new Error(`Unexpected URL: ${url}`);
  };
  try {
    process.chdir(directory);
    await generateCards();
    const read = (name) => ["light", "dark"].map((theme) => readFileSync(`dist/github-${name}-${theme}.svg`, "utf8"));
    return { calls, logs, languages: read("languages"), overviews: read("overview") };
  } finally {
    globalThis.fetch = previous.fetch;
    console.log = previous.log;
    process.env = previous.env;
    process.chdir(previous.directory);
    rmSync(directory, { recursive: true, force: true });
  }
}

test("without the stats token the cards cover public repositories and the log says so", async () => {
  const { calls, logs, languages, overviews } = await generateWith({});
  assert.ok(calls.some(({ url }) => url.includes("page=2")));
  assert.ok(calls.every(({ token }) => token === "Bearer public-token"));
  assert.match(logs.join("\n"), /::warning::PROFILE_STATS_TOKEN is not set/);
  for (const svg of languages) {
    assert.match(svg, /Lua 100\.0%/);
    assert.doesNotMatch(svg, /TypeScript|Rust/);
  }
  for (const svg of overviews) assert.match(svg, /last 12 months: 7;/);
});

test("the stats token adds private repositories to the languages, never to the overview or the log", async () => {
  const { calls, logs, languages, overviews } = await generateWith({ statsToken: "stats-token" });
  for (const svg of languages) assert.match(svg, /Rust 75\.0%, Lua 25\.0%/);
  for (const svg of overviews) assert.match(svg, /repositories: 3; Repositories original and public: 1;/);
  for (const { url, token } of calls) {
    if (/commits|search/.test(url)) assert.equal(token, "Bearer public-token");
  }
  assert.doesNotMatch([...logs, ...languages, ...overviews].join("\n"), /secret-project/);
});

test("a failed request stops the run without naming the private repository", async () => {
  await assert.rejects(generateWith({ statsToken: "stats-token", failOn: "secret-project" }), (error) => {
    assert.match(error.message, /returned 404/);
    assert.doesNotMatch(error.message, /secret-project/);
    return true;
  });
});
