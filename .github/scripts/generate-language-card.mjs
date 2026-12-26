import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { escapeXml, outline, svg, themes } from "./card-kit.mjs";

const owner = process.env.GITHUB_OWNER || "ice345";
const config = JSON.parse(
  readFileSync(new URL("../profile-config.json", import.meta.url), "utf8"),
);

// Which languages a file may count towards. Languages without an entry here never reach the card.
const languagesByExtension = {
  asm: ["Assembly"], astro: ["Astro"], bash: ["Shell"], c: ["C"], cc: ["C++"], clj: ["Clojure"],
  cpp: ["C++"], cs: ["C#"], css: ["CSS"], cxx: ["C++"], dart: ["Dart"], el: ["Emacs Lisp"], erl: ["Erlang"],
  ex: ["Elixir"], exs: ["Elixir"], fish: ["Shell"], frag: ["GLSL"], fs: ["F#"], glsl: ["GLSL"], go: ["Go"],
  h: ["C", "C++", "Objective-C"], hpp: ["C++"], hs: ["Haskell"], html: ["HTML"], java: ["Java"], jl: ["Julia"],
  js: ["JavaScript"], jsx: ["JavaScript", "JSX"], kt: ["Kotlin"], kts: ["Kotlin"], lua: ["Lua"], m: ["Objective-C"],
  mjs: ["JavaScript"], ml: ["OCaml"], mli: ["OCaml"], mts: ["TypeScript"], nix: ["Nix"], pl: ["Perl"], ps1: ["PowerShell"],
  py: ["Python"], rb: ["Ruby"], rs: ["Rust"], s: ["Assembly"], scala: ["Scala"], scm: ["Scheme"], scss: ["SCSS"],
  sh: ["Shell"], svelte: ["Svelte"], swift: ["Swift"], ts: ["TypeScript"], tsx: ["TypeScript", "TSX"],
  vim: ["Vim Script"], vue: ["Vue"], zig: ["Zig"], zsh: ["Shell"],
};

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

export function selectOriginalRepositories(repositories, account, { includePrivate = false } = {}) {
  return repositories.filter(
    (repository) =>
      !repository.fork &&
      !repository.archived &&
      (includePrivate || !repository.private) &&
      sameName(repository.owner.login, account) &&
      !sameName(repository.name, account),
  );
}

export function isIgnored(path, ignoredDirectories) {
  const folder = `/${path.toLowerCase()}`;
  return ignoredDirectories.some((directory) => folder.includes(`/${directory.toLowerCase()}/`));
}

/**
 * GitHub's byte counts include committed dependencies (OCaml_Study holds 11 MB of other people's OCaml), while
 * the file tree alone includes files GitHub already leaves out. The smaller of the two is the owner's own code.
 */
export function ownLanguages(languages, files, ignoredDirectories) {
  const own = {};
  for (const { path, size } of files) {
    if (isIgnored(path, ignoredDirectories)) continue;
    const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
    for (const language of languagesByExtension[extension] || []) {
      own[language] = (own[language] || 0) + size;
    }
  }
  return Object.fromEntries(
    Object.entries(languages)
      .map(([language, bytes]) => [language, Math.min(bytes, own[language] || 0)])
      .filter(([, bytes]) => bytes > 0),
  );
}

/** Ranked [language, bytes] pairs; a last ["Other", bytes, names] row holds whatever does not fit. */
export function aggregateLanguages(results, excludedLanguages, maxLanguages = 6) {
  if (!Number.isInteger(maxLanguages) || maxLanguages < 2 || maxLanguages > 6) {
    throw new Error("maxLanguages must be an integer between 2 and 6");
  }
  const excluded = new Set(excludedLanguages.map((language) => language.toLowerCase()));
  const aggregate = new Map();

  for (const languages of results) {
    for (const [language, bytes] of Object.entries(languages)) {
      // Filter before both ranking and normalization; excluded bytes never enter Other.
      if (!excluded.has(language.toLowerCase()) && Number.isFinite(bytes) && bytes > 0) {
        aggregate.set(language, (aggregate.get(language) || 0) + bytes);
      }
    }
  }

  const entries = [...aggregate.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  if (entries.length <= maxLanguages) return entries;
  const rest = entries.slice(maxLanguages - 1);
  return [
    ...entries.slice(0, maxLanguages - 1),
    ["Other", rest.reduce((sum, [, bytes]) => sum + bytes, 0), rest.map(([language]) => language)],
  ];
}

async function request(path, token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ice345-profile-readme",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com${path}`, { headers });
  if (!response.ok && response.status !== 409) {
    // Workflow logs are public: never print a path, it can hold the name of a private repository.
    throw new Error(`GitHub API returned ${response.status} for a ${path.split(/[/?]/)[1]} request`);
  }
  return response;
}

const fetchJson = async (path, token) => (await request(path, token)).json();

async function listRepositories(path, token) {
  const repositories = [];
  for (let page = 1; ; page += 1) {
    const batch = await fetchJson(`${path}&per_page=100&page=${page}`, token);
    repositories.push(...batch);
    if (batch.length < 100) return repositories;
  }
}

async function getOwnLanguages(repository, token) {
  const base = `/repos/${owner}/${repository.name}`;
  const languages = await fetchJson(`${base}/languages`, token);
  const excluded = config.excludedLanguages.map((language) => language.toLowerCase());
  if (Object.keys(languages).every((language) => excluded.includes(language.toLowerCase()))) return {};

  const tree = await fetchJson(
    `${base}/git/trees/${encodeURIComponent(repository.default_branch)}?recursive=1`, token,
  );
  if (tree.truncated) {
    throw new Error("A repository has too many files for one tree request; its languages cannot be checked");
  }
  const files = (tree.tree || []).filter((entry) => entry.type === "blob");
  return ownLanguages(languages, files, config.ignoredDirectories);
}

async function getCommitCount(repository, since, token) {
  const params = new URLSearchParams({ author: owner, since, per_page: "1" });
  const response = await request(`/repos/${owner}/${repository}/commits?${params}`, token);
  if (response.status === 409) return 0;

  const commits = await response.json();
  const link = response.headers.get("link") || "";
  const lastPage = link.match(/[?&]page=(\d+)>; rel="last"/);
  return lastPage ? Number(lastPage[1]) : commits.length;
}

async function mapWithConcurrency(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await callback(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

async function getOverviewStats(repositories, token) {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const commitCounts = await mapWithConcurrency(
    repositories, 4, (repository) => getCommitCount(repository.name, since, token),
  );
  const query = new URLSearchParams({
    q: `author:${owner} type:pr is:public created:>=${since.slice(0, 10)}`,
    per_page: "1",
  });

  return {
    stars: repositories.reduce((sum, repository) => sum + repository.stargazers_count, 0),
    repositories: repositories.length,
    commits: commitCounts.reduce((sum, count) => sum + count, 0),
    pullRequests: (await fetchJson(`/search/issues?${query}`, token)).total_count,
  };
}

const CARD = { width: 420, height: 226 };
const text = (x, y, size, fill, value) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}">${escapeXml(value)}</text>`;

function card(themeName, title, description, content) {
  const theme = themes[themeName];
  return svg({
    ...CARD,
    title,
    description,
    content: `<rect width="${CARD.width}" height="${CARD.height}" fill="${theme.glass}"/>
  ${outline(title, { x: 24, y: 36, size: 18, fill: theme.blue, tracking: 0.06 })}
  ${content}`,
  });
}

/** Five languages on the five lines of a staff: the further right the note, the larger the share. */
export function renderCard(entries, themeName) {
  const theme = themes[themeName];
  const title = "Programming Languages";
  if (entries.length === 0) {
    return card(themeName, title, "No language data remains after filtering.",
      text(24, 113, 14, theme.ink, "No matching language data yet."));
  }
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  const share = (bytes) => `${((bytes / total) * 100).toFixed(1)}%`;
  const other = entries.find((entry) => entry[2]);
  const rows = entries.filter((entry) => !entry[2]);

  const left = 112;
  const right = 334;
  const top = 64;
  const gap = Math.min(26, 108 / Math.max(1, rows.length - 1));
  const bottom = top + gap * (rows.length - 1);
  const reach = (right - left - 24) / Math.max(...rows.map(([, bytes]) => bytes));

  const staff = rows.map(([language, bytes], index) => {
    const y = top + index * gap;
    const x = (left + bytes * reach).toFixed(1);
    return `<path d="M${left} ${y}H${right}" stroke="${theme.control}" stroke-opacity=".45"/>
  <path d="M${left} ${y}H${x}" stroke="${theme.blue}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="5" fill="${theme.blue}"/>
  ${text(24, y + 5, 14, theme.ink, language)}
  ${outline(share(bytes), { x: 396, y: y + 6, size: 19, fill: theme.ink, face: "figures", anchor: "end" })}`;
  }).join("\n  ");
  const bars = `<path d="M${left} ${top}V${bottom}M${right - 4} ${top}V${bottom}" stroke="${theme.control}"/><path d="M${right} ${top}V${bottom}" stroke="${theme.control}" stroke-width="2"/>`;
  const names = other ? other[2].slice(0, 3).join(", ") + (other[2].length > 3 ? " …" : "") : "";
  const note = other ? text(24, 206, 13, theme.muted, `Other ${share(other[1])}: ${names}`) : "";

  return card(themeName, title,
    `${rows.map(([language, bytes]) => `${language} ${share(bytes)}`).join(", ")}${other ? `, other ${share(other[1])} (${other[2].join(", ")})` : ""}. Share of source bytes in original repositories, without bundled third-party code and frontend languages; not a measure of proficiency.`,
    `${bars}
  ${staff}
  ${note}`);
}

export function renderOverviewCard(stats, themeName) {
  const theme = themes[themeName];
  const rows = [
    ["Stars", "on public repositories", stats.stars],
    ["Repositories", "original and public", stats.repositories],
    ["Commits", "public, last 12 months", stats.commits],
    ["Pull requests", "public, last 12 months", stats.pullRequests],
  ];
  const content = rows.map(([label, note, value], index) => {
    const y = 72 + index * 42;
    const rule = index < rows.length - 1 ? `<path d="M24 ${y + 15}H396" stroke="${theme.control}" stroke-opacity=".35"/>` : "";
    return `${outline(label, { x: 24, y, size: 15, fill: theme.ink, tracking: 0.04 })}
  ${text(146, y, 13, theme.muted, note)}
  ${outline(Number(value).toLocaleString("en-US"), { x: 396, y: y + 2, size: 28, fill: theme.ink, face: "figures", anchor: "end" })}${rule}`;
  }).join("\n  ");
  return card(themeName, "GitHub Overview",
    `${rows.map(([label, note, value]) => `${label} ${note}: ${value}`).join("; ")}.`, content);
}

export async function generateCards() {
  const publicToken = process.env.GITHUB_TOKEN;
  const statsToken = process.env.PROFILE_STATS_TOKEN;

  const publicRepositories = selectOriginalRepositories(
    await listRepositories(`/users/${owner}/repos?type=owner&sort=updated`, publicToken), owner,
  );
  let languageRepositories = publicRepositories;
  if (statsToken) {
    languageRepositories = selectOriginalRepositories(
      await listRepositories("/user/repos?affiliation=owner&sort=updated", statsToken), owner, { includePrivate: true },
    );
    if (!languageRepositories.some((repository) => repository.private)) {
      console.log("::warning::PROFILE_STATS_TOKEN reaches no private repository; check its repository access.");
    }
  } else {
    console.log("::warning::PROFILE_STATS_TOKEN is not set; the language card covers public repositories only.");
  }
  languageRepositories = languageRepositories.filter(
    ({ name }) => !config.excludedRepositories.some((excluded) => sameName(excluded, name)),
  );

  const [results, overviewStats] = await Promise.all([
    mapWithConcurrency(languageRepositories, 4,
      (repository) => getOwnLanguages(repository, statsToken || publicToken)),
    getOverviewStats(publicRepositories, publicToken),
  ]);
  const entries = aggregateLanguages(results, config.excludedLanguages, config.maxLanguages);

  // Fetch all data before writing so a failed API request cannot publish a partial set.
  mkdirSync("dist", { recursive: true });
  for (const theme of Object.keys(themes)) {
    writeFileSync(`dist/github-languages-${theme}.svg`, renderCard(entries, theme));
    writeFileSync(`dist/github-overview-${theme}.svg`, renderOverviewCard(overviewStats, theme));
  }
  console.log(`Languages: ${entries.map(([language]) => language).join(", ") || "none"}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await generateCards();
}
