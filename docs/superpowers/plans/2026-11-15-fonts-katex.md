# Fonts and KaTeX CSS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load KaTeX CSS only on posts that contain math (auto-detected), and serve the four site fonts through Astro's Fonts API with preloads and metric-matched fallbacks.

**Architecture:** A remark plugin flags posts containing math nodes via `file.data.astro.frontmatter.math`; `BlogLayout` links the KaTeX stylesheet only when that flag is set. Fonts move to `src/assets/fonts/`, are declared in `astro.config.mjs` `fonts`, emitted per layout with `<Font>`, and referenced as `var(--font-…)`.

**Tech Stack:** Astro 7.3 (`fonts` config, `fontProviders.local()`, `<Font>` from `astro:assets`), remark-math / rehype-katex, `unist-util-visit` (already a transitive dep — add explicitly if imported), Playwright (cached Chromium 1228) for browser checks.

**Spec:** `docs/superpowers/specs/2026-11-15-fonts-katex-design.md`

## Global Constraints

- Branch `perf/fonts-katex`; no new branch.
- Look unchanged once fonts have loaded (except the deliberate Libre Caslon fallback `sans-serif` → `serif`, visible only before load).
- Math support stays: `remark-math`, `rehype-katex` remain installed and configured.
- KaTeX CSS must be built by Astro/Vite (no CDN), and its font `url()`s must resolve.
- Font table (exact): Roboto `--font-roboto` fallback `sans-serif`; Ubuntu Mono `--font-ubuntu-mono` `monospace`; Bitter `--font-bitter` `serif`; Libre Caslon `--font-libre-caslon` `serif`. All weight `normal`, style `normal`, display `swap`.
- Leave `.bn` / `.bn-lalon` classes in `global.css` alone. Delete `public/fonts/ubuntu.woff2`.
- `$SCRATCH` = `/tmp/claude-1000/-home-tajirhas9-work-tajirhasnain-com/2830dd29-1eee-41ef-ae28-50b3010b7832/scratchpad`. Preview via `npx astro preview` (daemon; note port).
- Temporary math test post `src/pages/blogs/math-test.mdx` is created for verification only and never committed.

## Review Focus

1. **Math in `.mdx` and `.md`** — a post with only inline `$x$`, only display `$$…$$`, or math only inside an MDX component child must still get the KaTeX CSS. → Task 2 temp post covers inline + display in `.mdx`; add a `.md` variant check in Task 2.
2. **`$` in code blocks / prose** — `nvim-flutter.mdx` has `$` in shell code; it must NOT trigger the flag (no KaTeX CSS there). → `katex only on math pages` check in Task 1 script, run after Task 2.
3. **Pages outside the two layouts** — `resume.astro`, `blogs.astro` use fonts too; each must still define every `--font-…` it uses. → `font vars defined` check covers all `dist/**/*.html`.
4. **Preload of unused fonts** — preloading a family a page never renders triggers "preloaded but not used" warnings. → browser check in Task 3 (console warnings + downloaded set).
5. **Theme toggle / dark mode** — fonts are theme-independent, but screenshots must be taken in both themes once to catch CSS ordering regressions from removing `@font-face` blocks in `global.css`. → Task 3 screenshots light + dark.

---

### Task 1: Baseline + font/KaTeX check script

**Files:**
- Create: `scripts/check-fonts.mjs`
- Commit also: this plan + the spec

**Interfaces:**
- Produces: `node scripts/check-fonts.mjs` → `PASS|FAIL|SKIP <name>` lines, exit 1 on any FAIL. Names: `katex only on math pages`, `katex on math pages`, `katex font urls resolve`, `font vars defined`, `font preloads`, `no legacy /fonts/ refs`.
- Produces: `$SCRATCH/fontcheck.mjs <outdir>` — for pages `/`, `/blogs`, `/resume`, `/blogs/ai/ai-engineering`, `/blogs/cp`: full-page screenshot after `document.fonts.ready` at 1280 and 390 (light; plus dark for `/` and the ai post); list of `.woff2` URLs downloaded; console warnings; CLS sum from `layout-shift` entries with every `.woff2` response delayed 600ms via `page.route`. Writes `<outdir>/report.json` + PNGs.

- [ ] **Step 1: Write `$SCRATCH/fontcheck.mjs`** as above (reuse Chromium path / BASE pattern from `$SCRATCH/imgshoot.mjs`).
- [ ] **Step 2: Baseline** — `npm run build`, start preview, `node $SCRATCH/fontcheck.mjs $SCRATCH/font-baseline`.
- [ ] **Step 3: Write `scripts/check-fonts.mjs`** (fs only). For every `dist/**/*.html`, page CSS = inline `<style>` + linked `/_astro/*.css` text.
  - `katex only on math pages`: no page without `class="katex` in its HTML has CSS containing `.katex`.
  - `katex on math pages`: every page with `class="katex` has CSS containing `.katex` (SKIP if no such page).
  - `katex font urls resolve`: every `url(...)` inside a CSS file containing `.katex` resolves to an existing file under `dist/` (SKIP if none).
  - `font vars defined`: every `var(--font-[a-z-]+` used in a page's CSS/inline styles is defined (`--font-x:`) in that page's CSS.
  - `font preloads`: `dist/index.html` and `dist/blogs/ai/ai-engineering/index.html` each have ≥ 1 `<link rel="preload"` with `as="font"`.
  - `no legacy /fonts/ refs`: no HTML/CSS in `dist/` contains `/fonts/` other than under `/_astro/`.
- [ ] **Step 4: Run, verify expected result** — `node scripts/check-fonts.mjs`. Expected: FAIL `katex only on math pages`, FAIL `font preloads`, FAIL `no legacy /fonts/ refs`; SKIP the two math-page checks; PASS `font vars defined` (vacuous).
- [ ] **Step 5: Commit** `scripts/check-fonts.mjs` + spec + plan — `chore: add font/KaTeX build checks, design + plan`.

---

### Task 2: KaTeX CSS only on math pages (K2)

**Files:**
- Create: `src/js/remark-math-flag.mjs`
- Modify: `astro.config.mjs` (`markdown.processor` `remarkPlugins`), `src/layouts/BlogLayout.astro:3` and `<head>`
- Temp (not committed): `src/pages/blogs/math-test.mdx`, `src/pages/blogs/math-test-md.md`

**Interfaces:**
- `export default function remarkMathFlag(): (tree, file) => void` — sets `file.data.astro.frontmatter.math = true` when the tree contains a node of type `math` or `inlineMath`; leaves it untouched otherwise. Registered as `remarkPlugins: [remarkMath, remarkMathFlag]`.
- `BlogLayout` reads `frontmatter.math`; when true emits `<link rel="stylesheet" href={katexCssHref}>` in `<head>`. How `katexCssHref` is produced is the builder's call (e.g. `import katexCssHref from 'katex/dist/katex.min.css?url'`) provided `katex font urls resolve` passes.

- [ ] **Step 1: Temp math posts** — `math-test.mdx` and `math-test-md.md` (frontmatter like `cp.mdx`: `layout: '../../layouts/BlogLayout.astro'`, `title`, `author`, `date: 2026-11-15`, `description`, `category: "Tech"`) containing inline `$a^2 + b^2 = c^2$` and display `$$\int_0^1 x\,dx$$`.
- [ ] **Step 2: Confirm failures** — build + `check-fonts`: `katex only on math pages` FAIL (non-math posts carry KaTeX CSS).
- [ ] **Step 3: Implement** plugin, config, layout change.
- [ ] **Step 4: Verify** — build + `check-fonts`: PASS `katex only on math pages`, PASS `katex on math pages`, PASS `katex font urls resolve`. `grep -c 'class="katex' dist/blogs/nvim-flutter/index.html` → 0. In preview, screenshot `/blogs/math-test` and `/blogs/math-test-md`: math rendered with KaTeX fonts (Playwright: every `.woff2` request 200, `document.fonts` includes `KaTeX_Main` status `loaded`).
- [ ] **Step 5: Delete temp posts**, rebuild, `check-fonts` math-page checks SKIP again. Commit `src/js/remark-math-flag.mjs astro.config.mjs src/layouts/BlogLayout.astro` — `perf(blog): load KaTeX CSS only on posts with math`.

---

### Task 3: Fonts through Astro Fonts API (F1)

**Files:**
- Move (`git mv`): `public/fonts/{roboto,ubuntu-mono,bitter,libre-caslon}.woff2` → `src/assets/fonts/`
- Delete (`git rm`): `public/fonts/ubuntu.woff2`
- Modify: `astro.config.mjs` (`fonts`), `src/styles/global.css` (remove 4 `@font-face`, body font), `src/layouts/Layout.astro`, `src/layouts/BlogLayout.astro`, `src/components/NavBar.astro:49`, `src/pages/blogs.astro:17`, `src/pages/resume.astro:273`

**Interfaces:**
- Config: `fonts: [{ provider: fontProviders.local(), name, cssVariable, fallbacks: [<generic>], options: { variants: [{ src: ['./src/assets/fonts/<file>.woff2'], weight: 'normal', style: 'normal', display: 'swap' }] } }, …]` per the Global Constraints table. (`display` placement per Astro 7 types — check `FamilyProperties`.)
- Every `'XLocal'` font-family → `var(--font-x)`; where a declaration lists two families (`resume.astro:273` `'BitterLocal', 'RobotoLocal'`) use `var(--font-bitter)` (its fallbacks already end in a generic family).
- `<Font cssVariable="--font-…" preload? />` in `<head>`: every family used on pages of that layout; `preload` only for families the Task 1 baseline shows downloaded above the fold on that layout's pages.

- [ ] **Step 1: Confirm failures** — `check-fonts`: `font preloads`, `no legacy /fonts/ refs` FAIL.
- [ ] **Step 2: Implement** config, moves, `<Font>` tags, `font-family` swaps, delete `ubuntu.woff2`.
- [ ] **Step 3: Verify build checks** — build + `node scripts/check-fonts.mjs` exit 0; `check-images` and `check-diagrams` still exit 0. `grep -rn "Local['\"]" src` → only `.bn`/`.bn-lalon` lines.
- [ ] **Step 4: Verify in browser** — `node $SCRATCH/fontcheck.mjs $SCRATCH/font-after`; compare to baseline:
  - screenshots identical in text rendering (pixel compare with `$SCRATCH/compare.py`; any diff viewed);
  - per page, downloaded font set = same families as baseline; every preloaded font is downloaded; no "preloaded … not used" console warnings;
  - CLS (fonts delayed 600ms) on `/` and the ai post ≤ baseline.
- [ ] **Step 5: Commit** — moved/deleted fonts + modified files — `perf(fonts): serve fonts via Astro Fonts API with preloads and fallbacks`.
