<script setup lang="ts">
/**
 * PipelineFlowchart: d3-rendered flowchart of the pdf2epub pipeline
 * (README → "How it works"). Click a node for details; hover highlights its edges.
 *
 * Requires: d3-selection, d3-shape
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { select as d3Select } from 'd3-selection'
import { linkHorizontal, linkVertical } from 'd3-shape'

type Group = 'extract' | 'ir' | 'review' | 'build'

interface FlowNode {
    id: string
    label: string
    sub?: string
    group: Group
    x: number
    y: number
    w?: number
    detail: string
}

interface FlowEdge {
    source: string
    target: string
    label?: string
    loop?: boolean
    dir?: 'h' | 'v'
    /** x offset of the source / target anchor (vertical edges), so edges sharing a node side don't overlap */
    sdx?: number
    tdx?: number
}

const props = withDefaults(defineProps<{ animate?: boolean }>(), { animate: true })
const emit = defineEmits<{ select: [node: FlowNode | null] }>()

const W = 1000
const H = 744
const NODE_H = 44

const GROUPS: Record<Group, { label: string; color: string }> = {
    extract: { label: 'Extraction', color: 'var(--flow-extract, #534ab7)' },
    ir: { label: 'Source of truth', color: 'var(--flow-ir, #0f6e56)' },
    review: { label: 'LLM review (optional)', color: 'var(--flow-review, #993c1d)' },
    build: { label: 'EPUB build', color: 'var(--flow-build, #185fa5)' },
}

const nodes: FlowNode[] = [
    {
        id: 'pdf', label: 'PDF', sub: 'input book', group: 'extract', x: 110, y: 64,
        detail: 'The source PDF: born-digital, scanned, or a mix of both.'
    },
    {
        id: 'rasterize', label: 'Rasterize', group: 'extract', x: 110, y: 124,
        detail: 'Scanned pages: the embedded scan is extracted at native resolution, not re-rendered. Digital pages: rendered at a fixed DPI. The PDF text layer is read too; hidden OCR text behind scans is marked as a hint only.'
    },
    {
        id: 'layout', label: 'Layout', sub: 'PP-DocLayout', group: 'extract', x: 110, y: 184,
        detail: 'Layout runs before OCR (PaddleOCR PP-DocLayout), so regions are known before any text is read.'
    },
    {
        id: 'text', label: 'Text', sub: 'PP-OCRv5 / text layer', group: 'extract', x: 110, y: 244,
        detail: 'OCR runs per line with the right script model. A good text layer skips OCR entirely; a hidden OCR layer is only treated as a hint. On macOS, Apple Vision can handle recognition.'
    },
    {
        id: 'running', label: 'Running', sub: 'headers / footers', group: 'extract', x: 110, y: 304,
        detail: 'Text repeating in the top, bottom or side margin across many pages becomes header, footer or side tab and is dropped. Detected page numbers vote on the printed numbering, which is kept as EPUB page markers.'
    },
    {
        id: 'figures', label: 'Figures', group: 'extract', x: 110, y: 364,
        detail: 'Pictures are cropped with overlapping body text painted out, captions are attached, background photos and ornaments are dropped, and a phone-friendly layout is chosen (full width or floating).'
    },
    {
        id: 'spreads', label: 'Spreads', sub: 'register + stitch', group: 'extract', x: 110, y: 424,
        detail: 'Two-page spreads: halves are registered (shift, scale, overlap, rotation) and stitched only when seam continuity is proven. Otherwise they become a candidate the LLM confirms. Content lost in the binding is never invented.'
    },
    {
        id: 'order', label: 'Order', sub: 'reading order', group: 'extract', x: 110, y: 484,
        detail: 'Recursive XY-cut reading order (right-to-left aware). Paragraphs split around pictures or across pages are joined, and footnote markers become links to their notes.'
    },
    {
        id: 'glyphs', label: 'Glyphs', sub: 'special marks', group: 'extract', x: 110, y: 544,
        detail: 'Inline marks OCR misreads (honorific ligatures, dingbats) are located on the scan by ink segmentation and clustered by shape. Until verified they stay as the printed image, never as guessed text.'
    },

    {
        id: 'ir', label: 'IR (JSON)', sub: 'source of truth', group: 'ir', x: 420, y: 544, w: 170,
        detail: 'The intermediate representation is the source of truth. Vue pages are generated from it; the LLM never writes markup.'
    },
    {
        id: 'vue', label: 'Vue pages', sub: 'work/<book>/pages/*.vue', group: 'ir', x: 760, y: 544, w: 200,
        detail: 'Codegen emits one .vue file per PDF page (p0001.vue …). PDF pages are only a dev unit. Hand-edited pages are detected and locked.'
    },
    {
        id: 'llm', label: 'LLM review', sub: 'page image · crops · phone render', group: 'review', x: 620, y: 324, w: 230,
        detail: 'Optional. Any OpenAI-compatible vision model compares each page image (plus zoomed crops and a phone render) with the IR blocks and returns edit operations (fix_text, set_role, reorder…). It also confirms spread candidates and verifies each distinct glyph once, applied book-wide.'
    },
    {
        id: 'validate', label: 'Validate edit ops', sub: 'no invented text', group: 'review', x: 420, y: 174, w: 190,
        detail: 'Edit ops are validated before being applied: no invented text, no unknown blocks, similarity guards.'
    },

    {
        id: 'vite', label: 'vite build', sub: '--mode epub', group: 'build', x: 880, y: 674, w: 130,
        detail: 'The EPUB build runs through Vite in epub mode.'
    },
    {
        id: 'ssr', label: 'SSR', group: 'build', x: 745, y: 674, w: 110,
        detail: 'Pages are server-side rendered to static markup.'
    },
    {
        id: 'xhtml', label: 'Chapter XHTML', group: 'build', x: 610, y: 674, w: 130,
        detail: 'Vue SSR output is re-serialized as strict XHTML, and pages are merged into chapters (a new chapter at each top-level heading). Print page numbers stay as pagebreak markers.'
    },
    {
        id: 'opf', label: 'OPF / nav', group: 'build', x: 475, y: 674, w: 110,
        detail: 'Package document, navigation and page-list are generated. An OFL font is embedded for scripts readers often lack (Arabic: Amiri).'
    },
    {
        id: 'zip', label: 'zip', group: 'build', x: 355, y: 674, w: 90,
        detail: 'Everything is packaged into the EPUB container.'
    },
    {
        id: 'epubcheck', label: 'epubcheck', group: 'build', x: 235, y: 674, w: 110,
        detail: 'The result is validated with epubcheck (needs Java).'
    },
    {
        id: 'epub', label: '<book>.epub', sub: 'out/', group: 'build', x: 100, y: 674, w: 130,
        detail: 'The finished, validated EPUB in out/.'
    },
]

const edges: FlowEdge[] = [
    { source: 'pdf', target: 'rasterize', dir: 'v' },
    { source: 'rasterize', target: 'layout', dir: 'v' },
    { source: 'layout', target: 'text', dir: 'v' },
    { source: 'text', target: 'running', dir: 'v' },
    { source: 'running', target: 'figures', dir: 'v' },
    { source: 'figures', target: 'spreads', dir: 'v' },
    { source: 'spreads', target: 'order', dir: 'v' },
    { source: 'order', target: 'glyphs', dir: 'v' },
    { source: 'glyphs', target: 'ir', dir: 'h' },
    { source: 'ir', target: 'vue', label: 'codegen', dir: 'h' },
    { source: 'ir', target: 'llm', label: 'blocks + page image', loop: true, dir: 'v', sdx: 45 },
    { source: 'llm', target: 'validate', label: 'edit ops', loop: true, dir: 'v' },
    { source: 'validate', target: 'ir', label: 'apply', loop: true, dir: 'v', tdx: -45 },
    { source: 'vue', target: 'vite', dir: 'v' },
    { source: 'vite', target: 'ssr', dir: 'h' },
    { source: 'ssr', target: 'xhtml', dir: 'h' },
    { source: 'xhtml', target: 'opf', dir: 'h' },
    { source: 'opf', target: 'zip', dir: 'h' },
    { source: 'zip', target: 'epubcheck', dir: 'h' },
    { source: 'epubcheck', target: 'epub', dir: 'h' },
]

const byId = new Map(nodes.map((n) => [n.id, n]))
const width = (n: FlowNode) => n.w ?? 150

const svgRef = ref<SVGSVGElement | null>(null)
const selectedId = ref<string | null>(null)
const selected = computed(() => (selectedId.value ? byId.get(selectedId.value) ?? null : null))

watch(selected, (n) => emit('select', n))

/** Path from the edge of `s` to the edge of `t`, curved with d3 link generators. */
function edgePath(e: FlowEdge): string {
    const s = byId.get(e.source)!
    const t = byId.get(e.target)!
    if (e.dir === 'h') {
        const leftToRight = t.x > s.x
        const sx = s.x + (leftToRight ? width(s) / 2 : -width(s) / 2)
        const tx = t.x + (leftToRight ? -width(t) / 2 - 6 : width(t) / 2 + 6)
        return linkHorizontal()({ source: [sx, s.y], target: [tx, t.y] }) ?? ''
    }
    const down = t.y > s.y
    const sy = s.y + (down ? NODE_H / 2 : -NODE_H / 2)
    const ty = t.y + (down ? -NODE_H / 2 - 6 : NODE_H / 2 + 6)
    return linkVertical()({ source: [s.x + (e.sdx ?? 0), sy], target: [t.x + (e.tdx ?? 0), ty] }) ?? ''
}

function edgeLabelPos(e: FlowEdge): [number, number] {
    const s = byId.get(e.source)!
    const t = byId.get(e.target)!
    const sx = s.x + (e.dir === 'h' ? 0 : e.sdx ?? 0)
    const tx = t.x + (e.dir === 'h' ? 0 : e.tdx ?? 0)
    const mx = (sx + tx) / 2
    const my = (s.y + t.y) / 2
    return e.dir === 'h' ? [mx, my - 12] : [mx + (tx >= sx ? 14 : -14), my]
}

/** Per-instance marker ids, so several diagrams on one page don't share arrowheads. */
const markerId = `pf-arrow-${Math.random().toString(36).slice(2, 8)}`
const loopMarkerId = `${markerId}-loop`

/** Set (or clear, with null) the selection and refresh highlighting; wired up in render(). */
let applySelection: (id: string | null) => void = (id) => {
    selectedId.value = id
}

function clearSelection() {
    applySelection(null)
}

function onKeydown(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && selectedId.value) clearSelection()
}

defineExpose({ clearSelection })

function render() {
    const svgEl = svgRef.value
    if (!svgEl) return
    const svg = d3Select(svgEl)
    // Keep <title>/<desc> (accessible name and description); redraw everything else.
    svg.selectAll(':scope > :not(title):not(desc)').remove()

    // Fixed-colour arrowheads (`context-stroke` is not supported by older Safari).
    const defs = svg.append('defs')
    const marker = (id: string, color: string) =>
        defs
            .append('marker')
            .attr('id', id)
            .attr('viewBox', '0 0 10 10')
            .attr('refX', 8)
            .attr('refY', 5)
            .attr('markerWidth', 7)
            .attr('markerHeight', 7)
            .attr('orient', 'auto-start-reverse')
            .append('path')
            .attr('d', 'M2 1L8 5L2 9')
            .attr('fill', 'none')
            .style('stroke', color)
            .attr('stroke-width', 1.5)
            .attr('stroke-linecap', 'round')
            .attr('stroke-linejoin', 'round')
    marker(markerId, 'var(--pf-muted)')
    marker(loopMarkerId, 'var(--flow-review, #993c1d)')

    // Lane backdrops
    const lanes = svg.append('g').attr('class', 'pf-lanes')
    const lane = (x: number, y: number, w: number, h: number, label: string) => {
        lanes.append('rect').attr('x', x).attr('y', y).attr('width', w).attr('height', h).attr('rx', 12)
            .attr('class', 'pf-lane')
        lanes.append('text').attr('x', x + 12).attr('y', y + 18).attr('class', 'pf-lane-label').text(label)
    }
    lane(15, 4, 190, 574, 'Extract')
    lane(300, 119, 590, 460, 'Review loop (optional)')
    lane(15, 624, 970, 100, 'Build')

    // Edges
    const edgeSel = svg
        .append('g')
        .attr('class', 'pf-edges')
        .selectAll<SVGPathElement, FlowEdge>('path')
        .data(edges)
        .join('path')
        .attr('d', edgePath)
        .attr('class', (d) => `pf-edge${d.loop ? ' pf-edge-loop' : ''}${props.animate ? ' pf-animated' : ''}`)
        .attr('fill', 'none')
        .attr('marker-end', (d) => `url(#${d.loop ? loopMarkerId : markerId})`)

    svg
        .append('g')
        .attr('class', 'pf-edge-labels')
        .selectAll('text')
        .data(edges.filter((e) => e.label))
        .join('text')
        .attr('class', 'pf-edge-label')
        .attr('x', (d) => edgeLabelPos(d)[0])
        .attr('y', (d) => edgeLabelPos(d)[1])
        .attr('text-anchor', (d) => {
            if (d.dir === 'h') return 'middle'
            const sx = byId.get(d.source)!.x + (d.sdx ?? 0)
            const tx = byId.get(d.target)!.x + (d.tdx ?? 0)
            return tx >= sx ? 'start' : 'end'
        })
        .attr('dominant-baseline', 'central')
        .text((d) => d.label!)

    // Nodes
    const nodeSel = svg
        .append('g')
        .attr('class', 'pf-nodes')
        .selectAll<SVGGElement, FlowNode>('g')
        .data(nodes)
        .join('g')
        .attr('class', 'pf-node')
        .attr('transform', (d) => `translate(${d.x - width(d) / 2},${d.y - NODE_H / 2})`)
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('aria-label', (d) => `${d.label}: ${d.detail}`)
        .style('--node-color', (d) => GROUPS[d.group].color)

    nodeSel
        .append('rect')
        .attr('width', width)
        .attr('height', NODE_H)
        .attr('rx', 8)

    nodeSel
        .append('text')
        .attr('class', 'pf-node-title')
        .attr('x', (d) => width(d) / 2)
        .attr('y', (d) => (d.sub ? 15 : NODE_H / 2))
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .text((d) => d.label)

    nodeSel
        .filter((d) => !!d.sub)
        .append('text')
        .attr('class', 'pf-node-sub')
        .attr('x', (d) => width(d) / 2)
        .attr('y', 31)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .text((d) => d.sub!)

    const highlight = (id: string | null) => {
        edgeSel.classed('pf-dim', (e) => id !== null && e.source !== id && e.target !== id)
        edgeSel.classed('pf-hot', (e) => id !== null && (e.source === id || e.target === id))
        nodeSel.classed('pf-dim', (n) => {
            if (id === null) return false
            if (n.id === id) return false
            return !edges.some((e) => (e.source === id && e.target === n.id) || (e.target === id && e.source === n.id))
        })
    }

    const select = (id: string | null) => {
        selectedId.value = id !== null && selectedId.value === id ? null : id
        nodeSel.classed('pf-selected', (n) => n.id === selectedId.value)
    }

    applySelection = (id) => {
        select(id)
        highlight(selectedId.value)
    }

    // Clicking empty space on the chart clears the selection.
    svg.on('click', () => applySelection(null))

    nodeSel
        .on('mouseenter', (_ev, d) => highlight(d.id))
        .on('mouseleave', () => highlight(selectedId.value))
        .on('focus', (_ev, d) => highlight(d.id))
        .on('blur', () => highlight(selectedId.value))
        .on('click', (ev: MouseEvent, d) => {
            ev.stopPropagation()
            select(d.id)
            highlight(selectedId.value)
        })
        .on('keydown', (ev: KeyboardEvent, d) => {
            if (ev.key === 'Escape') {
                applySelection(null)
            } else if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault()
                select(d.id)
                highlight(selectedId.value)
            }
        })

    nodeSel.classed('pf-selected', (n) => n.id === selectedId.value)
    highlight(selectedId.value)
}

onMounted(() => {
    render()
    window.addEventListener('keydown', onKeydown)
})
watch(() => props.animate, render)
onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    if (svgRef.value) d3Select(svgRef.value).selectAll('*').on('.', null)
})
</script>

<template>
    <figure class="pf">
        <!-- On narrow screens the diagram keeps a readable size and scrolls sideways inside this box. -->
        <div class="pf-scroll">
            <svg ref="svgRef" class="pf-svg" :viewBox="`0 0 ${W} ${H}`" role="img" aria-labelledby="pf-title pf-desc">
                <title id="pf-title">pdf2epub pipeline</title>
                <desc id="pf-desc">
                    A PDF is rasterized, laid out, OCR'd, cleaned of running heads, split into figures, spreads
                    are stitched, blocks are put in reading order and special glyphs are clustered, giving a JSON
                    IR. The IR generates Vue pages. Optionally, an LLM compares the IR with the page images and
                    proposes edit operations, which are validated and applied back to the IR. The Vue pages are
                    then built with Vite into chapter XHTML, packaged and validated as an EPUB.
                </desc>
            </svg>
        </div>
        <p class="pf-swipe">Swipe sideways to see the whole diagram.</p>

        <div class="pf-legend">
            <span v-for="(g, key) in GROUPS" :key="key" class="pf-legend-item">
                <span class="pf-swatch" :style="{ background: g.color }" />{{ g.label }}
            </span>
            <span class="pf-legend-item"><span class="pf-dash" />Review loop</span>
        </div>

        <figcaption class="pf-detail" aria-live="polite">
            <template v-if="selected">
                <div class="pf-detail-head">
                    <span>
                        <strong>{{ selected.label }}</strong>
                        <span v-if="selected.sub" class="pf-detail-sub"> · {{ selected.sub }}</span>
                    </span>
                    <button type="button" class="pf-clear" aria-label="Clear selection" @click="clearSelection">
                        Clear
                    </button>
                </div>
                <p>{{ selected.detail }}</p>
            </template>
            <p v-else class="pf-hint">Click a step to see what it does. Click empty space or press Esc to clear.</p>
        </figcaption>
    </figure>
</template>

<style scoped>
/* light-dark() follows the page's color-scheme (set in global.css), like the rest of the site. */
.pf {
    --flow-extract: light-dark(#534ab7, #afa9ec);
    --flow-ir: light-dark(#0f6e56, #5dcaa5);
    --flow-review: light-dark(#993c1d, #f0997b);
    --flow-build: light-dark(#185fa5, #85b7eb);
    --pf-text: light-dark(#1f1e1d, #e8e6df);
    --pf-muted: light-dark(#5f5e5a, #a8a69e);
    --pf-line: light-dark(#b4b2a9, #4a4944);
    --pf-surface: light-dark(#faf9f5, #1c1c1b);
    --pf-lane: light-dark(#f1efe8, #161615);
    margin: 0;
    font-family: var(--font-sans, system-ui, sans-serif);
    color: var(--pf-text);
}

.pf-scroll {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
}

.pf-svg {
    width: 100%;
    min-width: 680px; /* below this the labels get too small to read */
    height: auto;
    display: block;
}

.pf-swipe {
    display: none;
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--pf-muted);
}

/* show the hint exactly when the diagram is wider than its column (it then scrolls) */
.pf {
    container-type: inline-size;
}

@container (max-width: 679px) {
    .pf-swipe {
        display: block;
    }
}

.pf :deep(.pf-lane) {
    fill: var(--pf-lane);
    stroke: var(--pf-line);
    stroke-width: 0.5;
    stroke-dasharray: 4 4;
}

.pf :deep(.pf-lane-label) {
    font-size: 12px;
    fill: var(--pf-muted);
}

.pf :deep(.pf-edge) {
    stroke: var(--pf-muted);
    stroke-width: 1.4;
    transition: opacity 0.2s, stroke 0.2s;
}

.pf :deep(.pf-edge-loop) {
    stroke: var(--flow-review, #993c1d);
    stroke-dasharray: 6 5;
}

.pf :deep(.pf-edge.pf-hot) {
    stroke-width: 2.2;
    stroke: var(--pf-text);
}

.pf :deep(.pf-edge-loop.pf-hot) {
    stroke: var(--flow-review, #993c1d);
}

.pf :deep(.pf-dim) {
    opacity: 0.25;
}

.pf :deep(.pf-edge-label) {
    font-size: 12px;
    fill: var(--pf-muted);
    paint-order: stroke;
    stroke: var(--pf-lane);
    stroke-width: 4px;
}

.pf :deep(.pf-node) {
    cursor: pointer;
    outline: none;
    transition: opacity 0.2s;
}

.pf :deep(.pf-node rect) {
    fill: var(--pf-surface);
    stroke: var(--node-color);
    stroke-width: 1;
    transition: stroke-width 0.15s;
}

.pf :deep(.pf-node:hover rect),
.pf :deep(.pf-node:focus-visible rect) {
    stroke-width: 2;
}

.pf :deep(.pf-node.pf-selected rect) {
    stroke-width: 2.5;
    fill: color-mix(in srgb, var(--node-color) 12%, var(--pf-surface));
}

.pf :deep(.pf-node-title) {
    font-size: 14px;
    font-weight: 500;
    fill: var(--node-color);
}

.pf :deep(.pf-node-sub) {
    font-size: 11px;
    fill: var(--pf-muted);
}

@media (prefers-reduced-motion: no-preference) {
    .pf :deep(.pf-animated.pf-edge-loop) {
        animation: pf-flow 1.2s linear infinite;
    }
}

@keyframes pf-flow {
    to {
        stroke-dashoffset: -22;
    }
}

.pf-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: 8px;
    font-size: 13px;
    color: var(--pf-muted);
}

.pf-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.pf-swatch {
    width: 10px;
    height: 10px;
    border-radius: 3px;
}

.pf-dash {
    width: 22px;
    border-top: 2px dashed var(--flow-review, #993c1d);
}

.pf-detail {
    margin-top: 12px;
    padding: 12px 14px;
    border: 0.5px solid var(--pf-line);
    border-radius: 8px;
    font-size: 14px;
    min-height: 3.2em;
}

.pf-detail p {
    margin: 4px 0 0;
    line-height: 1.6;
}

.pf-detail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.pf-clear {
    font: inherit;
    font-size: 13px;
    padding: 2px 10px;
    border-radius: 6px;
    border: 0.5px solid var(--pf-line);
    background: transparent;
    color: var(--pf-muted);
    cursor: pointer;
}

.pf-clear:hover {
    color: var(--pf-text);
    background: var(--pf-lane);
}

.pf-detail-sub {
    color: var(--pf-muted);
}

.pf-hint {
    color: var(--pf-muted);
    margin: 0;
}
</style>
