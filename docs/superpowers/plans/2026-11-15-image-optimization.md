# Image Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve every raster image through Astro's `<Image>` so it gets build-time width/height, WebP and responsive `srcset`; fix the oversized, lazy-loaded homepage avatar.

**Architecture:** Used raster images move from `public/img/` to `src/assets/img/` and are imported by the page that shows them. `<Image>` from `astro:assets` (sharp service, already installed) emits sized WebP variants. A dependency-free node script checks the built HTML; Playwright screenshots + byte measurement prove look and weight.

**Tech Stack:** Astro 7 `astro:assets`, sharp, @astrojs/mdx, Playwright (cached in `~/.npm/_npx`, Chromium 1228) for screenshots.

**Spec:** `docs/superpowers/specs/2026-11-15-image-optimization-design.md`

## Global Constraints

- Branch `fix/blogs-layout-shift`; no new branch.
- Look unchanged: same crop, size, placement at 1280px and 390px wide.
- Output format WebP only (no AVIF). Default quality unless visibly worse.
- Keep every image's existing inline `style` and `alt` text verbatim.
- Leave in `public/img/`: `profile.jpg`, SVG icons, and the unused pdf2epub screenshots `done.webp`, `progress.webp`, `setup-check.webp`, `setup-model.webp`, and also `sciam-1914-supply.webp` (409KB, also unused).
- Never stage unrelated WIP: `.gitignore`, `src/components/NavBar.astro`, `src/styles/global.css`, and the `category` line in `src/pages/blogs/muslim.nvim.mdx`.
- Content-image widths: `[400, 800, 1200, W]` filtered to `≤ W` (W = source width), deduplicated.
- `$SCRATCH` = `/tmp/claude-1000/-home-tajirhas9-work-tajirhasnain-com/2830dd29-1eee-41ef-ae28-50b3010b7832/scratchpad`. Preview: `npx astro preview` (daemon, serves `dist/`; note its printed port).

## Review Focus

1. **Avatar crop** — source is portrait 1848×4000; the 150×150 output must be the same centered square `object-fit: cover` shows today, not a squashed or top-cropped image. → screenshot compare in Task 2.
2. **2× screens** — at devicePixelRatio 2 the browser must pick a variant ≥ 2× the CSS width (avatar 300px; content images ≥ rendered width × 2 up to source width). → `currentSrc` natural-width check in Tasks 2–4 measure step.
3. **Hero image not lazy** — pdf2epub's `popsci-1920-gilbreth` (first image, near top) and the avatar must not be `loading="lazy"`. → `check-images` assertions.
4. **Inline styles survive MDX → `<Image>`** — `max-width: min(100%, 420px)` on `convert.webp` and the `vw` limits on older posts must still apply. → screenshot compare (rendered box size identical).
5. **Old `/img/...` URLs** — nothing on the site may still reference a moved file (would 404). → `check-images` "no stale /img refs" check.

---

### Task 1: Baseline + image check script

**Files:**
- Create: `scripts/check-images.mjs`
- Commit also: this plan + `docs/superpowers/specs/2026-11-15-image-optimization-design.md`

**Interfaces:**
- Produces: `node scripts/check-images.mjs` — reads `dist/`, prints `PASS|FAIL|SKIP <name>` per check, exit 1 on any FAIL.
- Produces: `$SCRATCH/img-baseline/` PNGs `<name>-<w>.png` and `bytes.json`.
- Produces: `$SCRATCH/imgshoot.mjs <outdir>` (screenshots) and `$SCRATCH/imgbytes.mjs <out.json>` (per-page image bytes + `currentSrc` natural widths at 1280×dpr1, 390×dpr1, 390×dpr2).

- [ ] **Step 1: Write `$SCRATCH/imgshoot.mjs`** — same Playwright setup as `$SCRATCH/shoot.mjs` (executablePath Chromium 1228, `BASE` env). For each target, scroll into view, wait until `img.complete && naturalWidth > 0`, element-screenshot at 1280 and 390 wide:

| name | page | selector |
|---|---|---|
| avatar | `/` | `#avatar` |
| homelab | `/blogs/homelab` | `article img` (1st) |
| muslim | `/blogs/muslim.nvim` | `article img` (1st) |
| flutter | `/blogs/nvim-flutter` | `article img` (1st) |
| pdf-1 … pdf-6 | `/blogs/pdf2epub` | `article img` nth 0…5 |

- [ ] **Step 2: Write `$SCRATCH/imgbytes.mjs`** — for each page above, load, scroll to bottom slowly (trigger lazy loads), then record sum of `performance.getEntriesByType('resource')` `encodedBodySize` where `initiatorType === 'img'`, plus each img's `currentSrc` and `naturalWidth`/rendered width. Runs at 1280 dpr1, 390 dpr1, 390 dpr2.

- [ ] **Step 3: Baseline** — `npm run build`, start preview, run both scripts into `$SCRATCH/img-baseline/`.

- [ ] **Step 4: Write `scripts/check-images.mjs`** (fs only). Pages: `index`, `blogs/homelab`, `blogs/muslim.nvim`, `blogs/nvim-flutter`, `blogs/pdf2epub`. Checks (exact names):
  - `<page> img dimensions` — every `<img>` has numeric `width` and `height`.
  - `<page> img srcset` — every `<img>` whose `src` starts with `/_astro/` has `srcset`; and the page has ≥ 1 such img.
  - `no stale /img refs` — across all `dist/**/*.html`, no `src="/img/` except paths ending `.svg`.
  - `avatar priority` — in `index`, the img inside `id="avatar"` has `fetchpriority="high"`, no `loading="lazy"`, `srcset` containing `2x`.
  - `pdf2epub hero eager` — first `<img>` inside `<article` on pdf2epub has no `loading="lazy"`.

- [ ] **Step 5: Run, verify expected failures**

Run: `npm run build && node scripts/check-images.mjs`
Expected: FAIL on all `img srcset`, `img dimensions` for index/homelab/muslim/flutter, `no stale /img refs`, `avatar priority`. PASS `pdf2epub img dimensions`, `pdf2epub hero eager`.

- [ ] **Step 6: Commit**

```bash
git add scripts/check-images.mjs docs/superpowers/specs/2026-11-15-image-optimization-design.md docs/superpowers/plans/2026-11-15-image-optimization.md
git commit -m "chore: add image build checks, design + plan"
```

---

### Task 2: Homepage avatar

**Files:**
- Move: `public/img/profile.webp` → `src/assets/img/profile.webp` (`git mv`)
- Modify: `src/pages/index.astro:17` (+ import in frontmatter)

**Interfaces:**
- `<Image src={profile} alt="Syed Tajir Hasnain" width={150} height={150} densities={[1, 2]} fit="cover" position="center" priority />`. Existing `#avatar img` CSS stays.

- [ ] **Step 1: Confirm** `node scripts/check-images.mjs | grep -E 'avatar|index'` → FAIL lines.
- [ ] **Step 2: Implement** as above.
- [ ] **Step 3: Verify** build + `check-images`: `PASS avatar priority`, `PASS index img dimensions`, `PASS index img srcset`. `imgshoot` `avatar` vs baseline: same crop (view both PNGs; pixel noise from resampling OK). `imgbytes` at 390 dpr2: avatar `naturalWidth` = 300.
- [ ] **Step 4: Commit** `git add src/assets/img/profile.webp public/img/profile.webp src/pages/index.astro` → `perf(home): serve avatar at 150/300px with high priority`.

---

### Task 3: Older posts (homelab, muslim.nvim, nvim-flutter)

**Files:**
- Move (`git mv`): `public/img/{homelab,muslim.nvim,flutter_nvim}.png` → `src/assets/img/`
- Modify: `src/pages/blogs/homelab.mdx:11`, `src/pages/blogs/muslim.nvim.mdx:16`, `src/pages/blogs/nvim-flutter.mdx:10` (+ imports after frontmatter)

**Interfaces:**
- `import { Image } from 'astro:assets'` + image import after the frontmatter `---`.
- `sizes` per post (match inline styles): homelab `"40vw"`, muslim.nvim `"45vw"`, nvim-flutter `"(max-width: 1000px) 80vw, 800px"`. Widths per Global Constraints.

- [ ] **Step 1: Confirm** checks for those three pages FAIL.
- [ ] **Step 2: Implement** the three swaps.
- [ ] **Step 3: Verify** build + `check-images`: three pages PASS dimensions + srcset. Screenshots `homelab`, `muslim`, `flutter` same box size and look as baseline. `imgbytes` totals per page lower than baseline at 390 dpr1.
- [ ] **Step 4: Commit only the image hunk of muslim.nvim.mdx** — stage a blob built from `HEAD`'s version with just the image change applied (`git show HEAD:src/pages/blogs/muslim.nvim.mdx | <apply same edit> | git hash-object -w --stdin` → `git update-index --cacheinfo 100644,<hash>,src/pages/blogs/muslim.nvim.mdx`), then confirm `git diff src/pages/blogs/muslim.nvim.mdx` shows only the `category` line. Add the other files normally. Commit `perf(blogs): serve post images via astro:assets`.

---

### Task 4: pdf2epub post (and commit the post)

**Files:**
- Move (plain `mv`, untracked): the 6 used `public/img/pdf2epub/*.webp` (`popsci-1920-gilbreth`, `harpers-1864-spread`, `harpers-1900-spread-ai`, `popsci-1920-bear`, `convert`, `workbench`) → `src/assets/img/pdf2epub/`
- Modify: `src/pages/blogs/pdf2epub.mdx` (6 `<img>` → `<Image>`, imports after frontmatter)

**Interfaces:**
- `sizes="(max-width: 60em) 90vw, 800px"`; `convert.webp` (max-width 420px): `sizes="(max-width: 60em) min(90vw, 420px), 420px"`. Gilbreth gets `priority`; the rest default lazy. Drop the hand-written `width`/`height`/`loading` attributes (Image sets them).

- [ ] **Step 1: Confirm** `pdf2epub img srcset` FAIL.
- [ ] **Step 2: Implement.** `grep -n "/img/pdf2epub" src/pages/blogs/pdf2epub.mdx` → no output after.
- [ ] **Step 3: Verify** build + `node scripts/check-images.mjs` → all PASS (exit 0); `node scripts/check-diagrams.mjs` → all PASS. Screenshots `pdf-1…6` match baseline in box size and look. `imgbytes`: pdf2epub total at 390 dpr1 well below baseline; at 390 dpr2 each `naturalWidth` ≥ 2 × rendered width or = source width.
- [ ] **Step 4: Commit the post** — `git add src/pages/blogs/pdf2epub.mdx src/components/diagrams/pdf2epub-ai/ src/assets/img/pdf2epub/` (NOT `public/img/pdf2epub/`, which keeps only the 5 unused files). Commit `feat(blogs): add pdf2epub post with optimized images`.
