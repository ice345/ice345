# Profile maintenance

## Look

The page follows the bluebird-design skill: the official リズと青い鳥 site's white ground, grey mincho and two blues, a pink name, 1px lines, square corners, and the ink-blue night set for dark mode.

`bd-state: world=reality light=glass distance=0.35 density=breath images=official` (dark mode: `light=dusk`)

- The banner shows two lines, *music* and *code*, still apart. The closing line at the foot of the page joins them (`distance=1`).
- The banner picture is [assets/banner-picture.jpg](../assets/banner-picture.jpg), shown whole: no filter, fade or overlay. Its origin is unverified and it may be official art, so credit or replace it if that is settled.
- Never put a width and `prefers-color-scheme` in the same `media`. When a reader fixes GitHub to light or dark, GitHub rewrites such a source and drops the width, so the phone banner fills wide screens. `banner-narrow.svg` is one file that adapts to both themes instead.
- Colours live in `themes` in [card-kit.mjs](scripts/card-kit.mjs). They were emitted by the skill's `resolve.mjs`; change them there rather than in single cards.
- No brass or gold: that is the stage of 響け！ユーフォニアム, not this film.

GitHub shows SVGs as plain images, which cannot load web fonts. Headings, names and figures are therefore drawn from the outlines in [glyphs.json](scripts/glyphs.json) (Shippori Mincho and Cormorant Garamond, both SIL OFL 1.1). If a new heading needs a character that is missing, the generator says so: add it in [extract-glyphs.py](scripts/extract-glyphs.py) and run that again.

```sh
node .github/scripts/generate-page-art.mjs        # banner, headings, closing line
node .github/scripts/generate-featured-cards.mjs  # Featured Projects
```

Commit the SVGs these write to `assets/`. They are not published to the `output` branch.

## Language card

The card shows each language's share of the source code I wrote, in public and private repositories.

1. **Repositories.** All owned repositories, except forks, archived ones, this one, and those in `excludedRepositories`. `cs61a` is excluded because most of it is course-provided code.
2. **Own code.** GitHub's byte counts include committed dependencies. For each repository the script also reads the file tree, leaves out `ignoredDirectories`, and takes the smaller of the two numbers per language.
3. **Languages.** `excludedLanguages` hides frontend and markup languages before percentages are calculated.
4. **Rows.** At most `maxLanguages` (2–6). When there are more languages, the last row becomes `Other` and names what is in it.

All four settings are in [profile-config.json](profile-config.json). That file is public, so do not write the name of a private repository in it. An entry in `ignoredDirectories` is a folder name or a short path such as `nvim/local`.

The numbers describe file bytes, not proficiency. The overview card counts public repositories only.

### Token for private repositories

The workflow's own token cannot see other private repositories. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with **All repositories**, **Contents: Read-only** and **Metadata: Read-only**, then store it:

```sh
gh secret set PROFILE_STATS_TOKEN --repo ice345/ice345
```

- Without the secret, the card falls back to public repositories and the run shows a warning.
- With an expired token, the run fails and the last published cards stay online.
- Only percentages and language names are published. Private repository names never appear in cards, logs or error messages.

## Generate and check

```sh
node --test .github/scripts/*.test.mjs
GITHUB_TOKEN="$(gh auth token)" PROFILE_STATS_TOKEN="$(gh auth token)" node .github/scripts/generate-language-card.mjs
```

The activity SVGs are written to `dist/`, which is ignored by Git. The workflow runs the tests, generates the activity cards and the snake, and publishes them to the `output` branch on pushes to `master`, daily, or by manual dispatch. README references those published URLs, so local generation alone does not change the live cards.

The activity URLs include `?v=3` so browsers do not reuse cached images of an earlier layout. Raise it in all activity `src`/`srcset` references when the card layout or the language rules change; daily data updates keep the same URLs.

Before publishing a layout change, check the SVGs on the `output` branch and the live profile after the workflow succeeds. A local preview cannot detect stale remote image caches.

## Unused files

`assets/projects/` and `assets/resonance-banner-*.svg` belong to earlier layouts. Generated artwork experiments are kept locally in `assets/project-artwork/`, which Git ignores.
