# Diagram JS Weight Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render the 5 static blog diagrams at build time (zero client JS) and slim + defer the 2 interactive ones.

**Architecture:** Static diagrams become `.astro` components: SVG markup in the template, path strings computed in frontmatter with `d3-shape` at build time. Interactive diagrams stay Vue, import only d3 submodules, hydrate with `client:visible`, and SSR their `<svg viewBox>` so space is reserved before hydration. A dependency-free node script checks the built HTML/JS.

**Tech Stack:** Astro 7, @astrojs/vue, @astrojs/mdx, d3-shape / d3-selection / d3-transition / d3-ease, Playwright MCP for screenshots.

**Spec:** `docs/superpowers/specs/2026-11-15-diagram-js-weight-design.md`

## Global Constraints

- Work on branch `fix/blogs-layout-shift` (no new branch).
- Diagram appearance and behaviour must be unchanged (pixel-equivalent screenshots).
- No new runtime dependencies beyond `d3-selection`, `d3-shape`, `d3-transition`, `d3-ease`. No DOM shim.
- Never stage unrelated WIP: `.gitignore`, `src/components/NavBar.astro`, `src/pages/blogs/muslim.nvim.mdx`, `src/styles/global.css`, `public/img/pdf2epub/`.
- `src/pages/blogs/pdf2epub.mdx` and `src/components/diagrams/pdf2epub-ai/*` are an **untracked draft post**: edit them, but do NOT `git add` them. Their changes stay in the working tree.
- Keep existing element ids (`ai-1-1` … `ai-1-5`) and classes (`pdf-flowchart`, `pf`) so screenshots/selectors stay stable.

## Review Focus

1. **Marker id collisions** — several diagrams on one page each define an arrow `<marker>`; a duplicate id makes arrows render with another diagram's marker. Expect every `<marker id>` on a page to be unique. → check `unique marker ids` in Task 1 script.
2. **Narrow screens** — static diagrams keep `min-width: 560px` + `overflow-x: auto` at phone width (390px); expect horizontal scroll inside the diagram, not page overflow. → phone-width screenshots in Tasks 2–4.
3. **Layout shift on deferred hydration** — `client:visible` ToolCall must not change height when it hydrates. → `ToolCall SSR svg` check in Task 1 script + CLS check in Task 5.
4. **Animate toggle persistence** — ToolCall reads `localStorage['diagram-animate']`; after the change, toggling off then reloading must stay off. → manual step in Task 5.
5. **Pipeline keyboard/mouse selection** — hover/focus/click/Enter on Pipeline nodes must still highlight after lazy hydration. → manual step in Task 5.

---

### Task 1: Baseline screenshots, explicit d3 deps, check script

**Files:**
- Create: `scripts/check-diagrams.mjs`
- Modify: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: `node scripts/check-diagrams.mjs` — reads `dist/`, prints one `PASS|FAIL <check name>` line per check, exits 1 on any FAIL. Later tasks reference checks by name.
- Produces: baseline PNGs in `$SCRATCH/baseline/` (`$SCRATCH` = `/tmp/claude-1000/-home-tajirhas9-work-tajirhasnain-com/2830dd29-1eee-41ef-ae28-50b3010b7832/scratchpad`).

- [ ] **Step 1: Baseline build + screenshots (before any code change)**

Run `npm run build && npm run preview` (background, port 4321). With Playwright MCP, for each page/selector below, at viewport 1280×900 and 390×844, light and dark (`document.documentElement.setAttribute('data-theme','dark')`), scroll element into view, wait 1s, element-screenshot to `$SCRATCH/baseline/<name>-<w>-<theme>.png`:

| name | page | selector |
|---|---|---|
| one | /blogs/ai/ai-engineering | `#ai-1-1` |
| rag | /blogs/ai/ai-engineering | `#ai-1-2` |
| toolcall | /blogs/ai/ai-engineering | `.ai-1-3-wrap` |
| graph | /blogs/ai/ai-engineering | `#ai-1-4` |
| toolparse | /blogs/ai/ai-engineering | `#ai-1-5` |
| flowchart | /blogs/pdf2epub | `.pdf-flowchart` |
| pipeline | /blogs/pdf2epub | `.pf` |

For `toolcall`, uncheck the animate toggle first so the dot is not mid-flight. Also record `ls -l dist/_astro/*.js` to `$SCRATCH/baseline/js-sizes.txt`.

- [ ] **Step 2: Add explicit d3 submodule deps**

Run: `npm install d3-selection d3-shape d3-transition d3-ease`
Expected: four entries added to `dependencies` (versions already present transitively under `d3@7`).

- [ ] **Step 3: Write `scripts/check-diagrams.mjs`**

Plain Node ESM, `fs` only. Pages: `dist/blogs/ai/ai-engineering/index.html` and `dist/blogs/pdf2epub/index.html` (if pdf2epub page missing, print `SKIP` for its checks — it is an untracked draft). Checks (exact names):

- `ai-engineering islands` — the set of `component-url` values on `<astro-island>` elements, by basename prefix, equals `{AiDiagramToolCall}`, and each of those islands has `client="visible"`.
- `pdf2epub islands` — same, equals `{PDF2EPUBPipeline}`, `client="visible"`.
- `static ai-1-1` / `static ai-1-2` / `static ai-1-4` / `static ai-1-5` — HTML matches `id="ai-1-N"[^>]*><svg[^>]*viewBox="<vb>"` with viewBoxes `0 0 800 280`, `0 0 800 340`, `0 70 800 445`, `0 0 800 420` respectively.
- `static pdf-flowchart` — `class="pdf-flowchart[^"]*"[^>]*><svg[^>]*viewBox="0 0 760 1110"`.
- `ToolCall SSR svg` — `id="ai-1-3"[^>]*><svg[^>]*viewBox="0 0 800 730"`.
- `unique marker ids` — per page, every `<marker[^>]*id="..."` value occurs once.
- `no large JS chunk` — every `dist/_astro/*.js` is under 100_000 bytes.

- [ ] **Step 4: Run it, verify expected failures**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: FAIL on islands, all `static …`, `ToolCall SSR svg`, `no large JS chunk` (280721-byte chunk). `unique marker ids` PASS (markers are client-rendered, none in HTML yet).

- [ ] **Step 5: Commit**

```bash
git add scripts/check-diagrams.mjs package.json package-lock.json docs/superpowers/specs/2026-11-15-diagram-js-weight-design.md docs/superpowers/plans/2026-11-15-diagram-js-weight.md
git commit -m "chore: add diagram build checks, explicit d3 submodule deps, design + plan"
```

---

### Task 2: AiDiagramOne → static Astro (establishes pattern)

**Files:**
- Create: `src/components/diagrams/AiDiagramOne.astro`
- Delete: `src/components/diagrams/AiDiagramOne.vue`
- Modify: `src/components/diagrams/palette.js` (add helper), `src/pages/blogs/ai/ai-engineering.mdx:27-29`

**Interfaces:**
- Produces in `palette.js`: `export const paintAttrs = (role) => ({ fill: palette[role].fill, stroke: palette[role].stroke })` — used as `<rect {...paintAttrs('llm')} />` in all static diagrams. Keep existing `paint`, `ink`, `arrow`, `palette` exports (ToolCall still uses `paint`).
- Pattern for Tasks 3–4: frontmatter imports `line, curveBasis` from `d3-shape`; computes path `d` strings; template is `<div id="ai-1-1"><svg viewBox=… preserveAspectRatio="xMidYMin meet">…</svg></div>`; `<style>` is the old scoped style with `:deep(svg)` → `svg`. Marker ids: `arrow-<diagram>` (here `arrow-one`).

- [ ] **Step 1: Confirm check fails**

Run: `npm run build && node scripts/check-diagrams.mjs | grep 'ai-1-1'`
Expected: `FAIL static ai-1-1`

- [ ] **Step 2: Implement `AiDiagramOne.astro`**

Port every `svg.append(...)` in `AiDiagramOne.vue` to literal SVG elements with identical attributes/text. Edge paths: `line().curve(curveBasis).x(d=>d.x).y(d=>d.y)(points)` over the same four point arrays. Marker id `arrow-one` (was `arrow`).

- [ ] **Step 3: Swap MDX usage**

In `ai-engineering.mdx`: import from `AiDiagramOne.astro`, render `<AiDiagramOne />` (no `client:` directive). Delete `AiDiagramOne.vue`.

- [ ] **Step 4: Verify**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: `PASS static ai-1-1`, `PASS unique marker ids`.
Screenshot `one` at all 4 variants (Task 1 table) to `$SCRATCH/after/`; compare with baseline by viewing both — must be visually identical.

- [ ] **Step 5: Commit**

```bash
git add src/components/diagrams/AiDiagramOne.astro src/components/diagrams/AiDiagramOne.vue src/components/diagrams/palette.js src/pages/blogs/ai/ai-engineering.mdx
git commit -m "perf(diagrams): render AiDiagramOne at build time"
```

---

### Task 3: AiDiagramRAG, AiDiagramGraph, AiDiagramToolParse → static Astro

**Files:**
- Create: `src/components/diagrams/AiDiagramRAG.astro`, `AiDiagramGraph.astro`, `AiDiagramToolParse.astro`
- Delete: the three matching `.vue` files
- Modify: `src/pages/blogs/ai/ai-engineering.mdx` (imports/usages at ~69-71, ~109-111, ~138-140)

**Interfaces:**
- Consumes: `paintAttrs`, `ink`, `arrow` from `palette.js`; pattern from Task 2.
- Marker ids keep existing names: `arrow-rag`, `arrow-graph`, `arrow-parse`. Preserve `marker-start` on bidirectional edges (RAG `s2v`, Graph `both`).

- [ ] **Step 1: Confirm checks fail**

Run: `npm run build && node scripts/check-diagrams.mjs | grep -E 'ai-1-(2|4|5)'`
Expected: three FAIL lines.

- [ ] **Step 2: Port the three diagrams** following the Task 2 pattern; `ToolParse` uses `line()` without curve. Graph's viewBox is `0 70 800 445` — keep it.

- [ ] **Step 3: Swap MDX usages** (no `client:` directive), delete `.vue` files.

- [ ] **Step 4: Verify**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: `PASS static ai-1-2`, `PASS static ai-1-4`, `PASS static ai-1-5`, `PASS unique marker ids`.
Screenshots `rag`, `graph`, `toolparse` × 4 variants match baseline.

- [ ] **Step 5: Commit**

```bash
git add src/components/diagrams/AiDiagram{RAG,Graph,ToolParse}.{astro,vue} src/pages/blogs/ai/ai-engineering.mdx
git commit -m "perf(diagrams): render RAG, Graph and ToolParse diagrams at build time"
```

---

### Task 4: PDF2EPUBFlowchart → static Astro (untracked, no commit)

**Files:**
- Create: `src/components/diagrams/pdf2epub-ai/PDF2EPUBFlowchart.astro`
- Delete: `src/components/diagrams/pdf2epub-ai/PDF2EPUBFlowchart.vue`
- Modify: `src/pages/blogs/pdf2epub.mdx:44-46`

**Interfaces:**
- Props: `responsive?: boolean` (default `true`) — same semantics as the Vue prop (`width="100%"` vs fixed `760`/`1110`).
- Keeps its own local `palette`, `nodes`, `edges`, `shapePath` (move them to frontmatter verbatim). Marker id fixed: `arrow-pdf-flow` (replaces `Math.random()` id — build output must be deterministic).

- [ ] **Step 1: Confirm check fails**

Run: `npm run build && node scripts/check-diagrams.mjs | grep pdf-flowchart`
Expected: `FAIL static pdf-flowchart`

- [ ] **Step 2: Port** — `nodes.map` / `edges.map` in the template reproduce the d3 joins (node `<g transform>` with shape path, label, optional `label2`, optional `sub`; edges with `loop` class and optional labels). Keep `role="img"` and the `aria-label` text exactly. Styles: `:deep(.x)` → `.x`.

- [ ] **Step 3: Swap MDX usage** (no `client:`), delete `.vue`.

- [ ] **Step 4: Verify**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: `PASS static pdf-flowchart`, `PASS unique marker ids`.
Screenshots `flowchart` × 4 variants match baseline.

- [ ] **Step 5: No commit** — files are part of the untracked pdf2epub draft. Confirm `git status` shows them only as untracked/working-tree.

---

### Task 5: Slim and defer the interactive diagrams; drop `d3`

**Files:**
- Modify: `src/components/diagrams/AiDiagramToolCall.vue`, `src/pages/blogs/ai/ai-engineering.mdx:96-98`, `package.json`, `package-lock.json`
- Modify (untracked, no commit): `src/components/diagrams/pdf2epub-ai/PDF2EPUBPipeline.vue`, `src/pages/blogs/pdf2epub.mdx:77-79`

**Interfaces:**
- ToolCall: `import { select } from 'd3-selection'`, `import 'd3-transition'` (side-effect: adds `.transition()`/`.interrupt()` to selections), `import { line } from 'd3-shape'`, `import { easeCubicInOut } from 'd3-ease'`. Template SSRs `<div id="ai-1-3"><svg viewBox="0 0 800 730" preserveAspectRatio="xMidYMin meet"></svg></div>`; `render()` selects that existing `svg` and clears its children instead of appending a new one.
- Pipeline: `import { select } from 'd3-selection'`, `import { linkHorizontal, linkVertical } from 'd3-shape'`. Already SSRs its `<svg>`; no template change.

- [ ] **Step 1: Confirm checks fail**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: FAIL `ai-engineering islands` (client="load"), `pdf2epub islands`, `ToolCall SSR svg`, `no large JS chunk`.

- [ ] **Step 2: ToolCall** — named imports; SSR svg as above; `render()` reuses it.

- [ ] **Step 3: Pipeline** — named imports only.

- [ ] **Step 4: MDX** — `client:load` → `client:visible` for `AiDiagramToolCall` and `PDF2EPUBPipeline`.

- [ ] **Step 5: Drop umbrella package**

Run: `grep -rn "from ['\"]d3['\"]" src` → expect no output. Then `npm uninstall d3`.

- [ ] **Step 6: Verify build checks**

Run: `npm run build && node scripts/check-diagrams.mjs`
Expected: every line PASS (exit 0). Record `ls -l dist/_astro/*.js` to `$SCRATCH/after/js-sizes.txt`; total JS must be well below baseline 396730 bytes.

- [ ] **Step 7: Verify behaviour (Review Focus 3–5)**

In preview with Playwright MCP:
- ToolCall: measure `#ai-1-3` height before scrolling to it and after hydration — must be equal. Screenshots (animate off) × 4 variants match baseline. Animation dot runs when toggle on. Toggle off → reload → still off.
- Pipeline: screenshots × 4 match baseline. Hover a node → highlight; Tab to a node + Enter → selected; click empty svg → cleared.
- Console: no errors on either page.

- [ ] **Step 8: Commit (tracked files only)**

```bash
git add src/components/diagrams/AiDiagramToolCall.vue src/pages/blogs/ai/ai-engineering.mdx package.json package-lock.json
git commit -m "perf(diagrams): lazy-hydrate ToolCall with d3 submodules, drop d3 umbrella"
```
