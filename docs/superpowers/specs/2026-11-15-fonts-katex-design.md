# Fonts and KaTeX CSS — design

Date: 2026-11-15
Size: small change
Follows: diagram JS and image passes of the same general performance cleanup.

## Intent

Remove render-blocking CSS that pages don't use, get fonts downloading earlier, and make the
fallback → web-font swap move text as little as possible. Look unchanged once fonts load.

Current state:
- `BlogLayout.astro` imports `katex/dist/katex.min.css` (~23KB of the 32KB render-blocking
  `BlogLayout` stylesheet) on every blog page and the blog index. No post contains math today.
  The owner may write math posts later, so math support stays.
- Four local fonts in `public/fonts/` via hand-written `@font-face` in `global.css`
  (`font-display: swap`, no preload): `RobotoLocal` (body: `global.css`, `blogs.astro`,
  `resume.astro`), `UbuntuMonoLocal` (`NavBar.astro`), `BitterLocal` (`BlogLayout.astro` ×2,
  `resume.astro`), `LibreCaslonLocal` (`BlogLayout.astro` article).
- `public/fonts/ubuntu.woff2` is unused by any `@font-face`.

## Goals

- KaTeX CSS (and therefore its fonts) loads only on pages that contain math, detected
  automatically — no per-post flag to remember.
- Fonts preloaded on the pages that use them above the fold, with metric-matched fallback
  faces so the swap shifts as little as possible.
- Font files served with hashed names (long-cacheable).

## Non-goals

- Changing which fonts the site uses, adding weights, or subsetting.
- Expressive Code's own CSS (`ec.*.css`) — separate concern.
- The `.bn` / `.bn-lalon` classes (Bengali fonts never defined): left alone, the site has a
  `bn` locale and they may be wanted later.

## Anti-goals

- A future math post rendering unstyled (missing KaTeX CSS or broken KaTeX font URLs).
- Any page losing its font (an undefined CSS variable falls back to the browser default).
- Preloading fonts a page doesn't use (wasted bandwidth, console warnings).

## Approaches

- **KaTeX — K1 manual `math: true` flag**: simplest; easy to forget.
- **KaTeX — K2 automatic detection** (chosen): a small remark plugin sets the flag when the
  post contains math nodes; the layout reads it.
- **Fonts — F1 Astro Fonts API** (chosen): `fonts` config + `<Font>` component — preload links,
  generated metric-matched fallbacks, hashed files. Touches ~6 `font-family` declarations.
- **Fonts — F2 hand-written preload + fallback overrides**: fewer files, but fallback metrics
  are hand-tuned guesswork and must be redone if a font changes.

## Design

### KaTeX (K2)

- `src/js/remark-math-flag.mjs`: remark plugin, runs after `remark-math`; if the tree has any
  `math` or `inlineMath` node, sets `file.data.astro.frontmatter.math = true`.
- Register it in `astro.config.mjs` `markdown.processor` `remarkPlugins`, after `remarkMath`
  (MDX extends the markdown config, so it applies to `.mdx` too — verify).
- `BlogLayout.astro`: drop the global `import "katex/dist/katex.min.css"`; when
  `frontmatter.math` is true, emit a `<link rel="stylesheet">` to the KaTeX CSS. The CSS must be
  emitted through the build (not hot-linked from a CDN) and its `url()` font references must
  resolve — verify the KaTeX `.woff2` files return 200 on a math page.
- `remark-math` and `rehype-katex` stay installed and configured.

### Fonts (F1)

- Move used fonts `public/fonts/{roboto,ubuntu-mono,bitter,libre-caslon}.woff2` →
  `src/assets/fonts/`. Delete unused `public/fonts/ubuntu.woff2` (tracked; recoverable from git).
- `astro.config.mjs` top-level `fonts` with `fontProviders.local()`, one family each, weight
  `normal`, style `normal`, `display: swap`:

| name | cssVariable | fallbacks |
|---|---|---|
| Roboto | `--font-roboto` | `sans-serif` |
| Ubuntu Mono | `--font-ubuntu-mono` | `monospace` |
| Bitter | `--font-bitter` | `serif` |
| Libre Caslon | `--font-libre-caslon` | `serif` |

- Remove the four `@font-face` blocks from `global.css`; every `font-family` that named a
  `*Local` family uses `var(--font-…)` instead.
- `<Font cssVariable=… />` in the `<head>` of `Layout.astro` and `BlogLayout.astro` for every
  family used by pages on that layout; `preload` only for the families those pages render
  above the fold.
- `LibreCaslonLocal` currently falls back to `sans-serif`; it becomes `serif` (the right
  class for Caslon; only visible before the font loads). Owner's call to revert.

## Verification

- Build check script (`scripts/check-fonts.mjs`, same style as the others):
  - no blog page without math links a stylesheet containing `.katex`;
  - a temporary math post (not committed) does link it, and its KaTeX font URLs exist in `dist/`;
  - every page's `font-family: var(--font-…)` references a variable that page defines;
  - preload links exist on home and on blog posts, and only for fonts that page uses;
  - no `/fonts/` path references remain.
- Browser check: on each page, the set of font files downloaded equals the preloaded set plus
  any non-preloaded families actually used; no "preloaded but not used" console warnings.
- Before/after screenshots of home, blog index, resume and a blog post after fonts load:
  identical text rendering.
- Layout shift during font swap (CLS from fonts) on home and a blog post: lower than or equal
  to baseline.

## Left to the builder

- Exact preload set per layout (from what each page actually downloads today).
- How the KaTeX stylesheet URL is produced (e.g. `?url` import vs. a small CSS-only entry),
  as long as the font URLs inside it resolve.
