# Diagram JS weight — design

Date: 2026-11-15
Size: small change

## Intent

General performance cleanup, starting with JavaScript weight. Blog diagrams ship
~345KB of JS (full d3 ≈ 280KB + Vue runtime ≈ 65KB) and hydrate on page load
(`client:load`), even though 5 of the 7 diagrams are static pictures.

## Goals

- Static diagrams render at build time: SVG in HTML, zero client JS.
- Interactive diagrams ship only the d3 modules they use, and hydrate when scrolled
  into view.
- Visual output unchanged.

## Non-goals

- Removing Vue entirely (approach C).
- Images, fonts, KaTeX CSS — later passes.

## Anti-goals

- Any visible change in diagram appearance or behaviour.
- Layout shift introduced by deferred hydration.

## Approaches

- **A. Quick trim** — named d3 submodule imports + `client:visible` on all 7. Keeps
  Vue and 7 hydrated islands.
- **B. Build-time static diagrams + trim interactive ones** — chosen. Most of the gain;
  risky rewrite limited to diagrams that never change.
- **C. Remove Vue** — B plus rewriting `PDF2EPUBPipeline` (600 lines, reactive) and
  `AiDiagramToolCall` in vanilla JS. Too much rewrite risk for a cleanup.

## Design

### Static diagrams → `.astro`

`AiDiagramOne`, `AiDiagramRAG`, `AiDiagramGraph`, `AiDiagramToolParse`,
`PDF2EPUBFlowchart` become `.astro` components in the same folders.

- SVG markup written in the template, data-driven (node/edge arrays in frontmatter,
  mapped in the template). No DOM shim.
- Paths computed in frontmatter with `d3-shape` (`line`, `curveBasis`) — runs in Node.
- Colours from existing `palette.js` (hardcoded, no runtime theme — no change needed).
- `:deep()` selectors become plain scoped Astro styles.
- Marker ids made unique per diagram (today `AiDiagramOne` uses bare `#arrow`, which
  can collide with other diagrams on the same page).
- MDX imports switch from `.vue` to `.astro`; `client:load` removed.
- Old `.vue` files deleted.

### Interactive diagrams (stay Vue)

`AiDiagramToolCall`, `PDF2EPUBPipeline`:

- `import * as d3 from 'd3'` → named imports from `d3-selection`, `d3-shape`,
  `d3-transition`, `d3-ease` (added as explicit dependencies).
- `client:load` → `client:visible`.
- Container gets a reserved size (`aspect-ratio` from its viewBox) so nothing shifts
  when it hydrates.
- `d3` umbrella package removed from `package.json` if nothing else uses it.

## Verification

- Before/after `astro build`: compare `dist/_astro` JS sizes; expect the AI post to load
  1 island instead of 5 and the d3 chunk to drop well below 280KB.
- Before/after screenshots of every diagram, light and dark theme, desktop and phone
  width; must match.
- Check the ToolCall animation and Pipeline interactions still work after scrolling to them.

## Left to the builder

- Exact d3 submodules per interactive file (read from usage).
- Whether a tiny shared helper for markers/arrows is worth extracting across the
  static `.astro` diagrams.
