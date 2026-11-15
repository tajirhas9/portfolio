# Image optimization — design

Date: 2026-11-15
Size: small change
Follows: `2026-11-15-diagram-js-weight-design.md` (same general performance cleanup)

## Intent

General cleanup: cut image bytes per page, stop layout shift from images, keep the look
identical.

Current state:
- Homepage avatar `public/img/profile.webp` is 1848×4000 (396KB) shown at 150×150, and is
  `loading="lazy"` despite being above the fold.
- `homelab.png`, `muslim.nvim.png`, `flutter_nvim.png` have no width/height (layout shift),
  are PNG, and two are ~1900px wide but shown under half the screen.
- pdf2epub post: 6 images, 5 of them 1600px webp at 315–410KB, served full size to phones.

## Goals

- Every content image gets build-time width/height, WebP output, and responsive `srcset`.
- Avatar served at 150px and 300px (for 2× screens), eager and high priority.
- Visual appearance unchanged at desktop and phone width.

## Non-goals

- SVG icons (`email-icon.svg` etc.) — already tiny.
- AVIF output (extra build time, small extra gain over WebP).
- Fonts, KaTeX CSS — later passes.

## Anti-goals

- Any visible change in crop, size or placement of an image.
- Blurrier images on high-density screens.

## Approaches

- **A. Astro `astro:assets` (`<Image>`)** — chosen. Images move to `src/assets/img/`; build
  generates sized WebP variants, `srcset`, width/height. Works automatically for future
  images. Cost: image URLs change to hashed `/_astro/...` paths.
- **B. One-off resize in `public/`** — keeps URLs, but a single size per image and manual
  work for every future image.
- **C. Avatar only** — smallest; leaves the rest untouched.

## Design

- Move used images from `public/img/` to `src/assets/img/` (same sub-structure, e.g.
  `src/assets/img/pdf2epub/`). Import them in the `.astro`/`.mdx` files and render with
  `<Image>` from `astro:assets` (sharp is already installed).
- Content images: `widths` up to the source width (e.g. 400/800/1200/1600, capped), `sizes`
  matching the article column (≤ 800px desktop, ~90vw on phones), `format="webp"`. Existing
  inline styles (`max-width`, `margin`, etc.) and alt text kept as-is.
- Lazy loading: keep first image of each post eager (pdf2epub's `popsci-1920-gilbreth` is
  the hero); others `loading="lazy"` (Astro default).
- Avatar: `<Image width={150} height={150} densities={[1, 2]} loading="eager"
  fetchpriority="high">`, cropped center as today's `object-fit: cover`.

## Housekeeping calls

- `public/img/profile.jpg` (2.3MB, unused) — left in place: it may be linked from outside the
  site. Owner can delete later.
- Unused pdf2epub screenshots (`done`, `progress`, `setup-check`, `setup-model`) — left in
  `public/img/pdf2epub/`, not moved. Owner decides whether to delete.
- The pdf2epub post (`pdf2epub.mdx`, its diagrams, its images) gets committed with this work,
  since the owner has finished editing it.
- `muslim.nvim.mdx` has an unrelated uncommitted change (category). Only the image hunk is
  committed; the category change stays in the working tree.

## Verification

- `scripts/check-diagrams.mjs`-style build check: every `<img>` in built blog/home HTML has
  width, height, and (for content images) `srcset`; no `<img src="/img/...">` remains for
  moved images.
- Before/after screenshots of each image's area (desktop 1280 and phone 390), must match
  visually (resampling may cause tiny pixel noise; crop/size/placement must be identical).
- Byte totals per page before vs after (largest image variant actually picked by the browser
  at each width).
- Avatar: not lazy, `fetchpriority="high"`, ~300px source max.

## Left to the builder

- Exact `widths` per image and the `sizes` string per post layout (homelab's `40vw` and
  muslim.nvim's `45vw` differ from the article column).
- WebP quality setting (default unless visibly worse).
