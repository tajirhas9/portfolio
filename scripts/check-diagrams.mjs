// Checks the built site (dist/) for blog diagram rendering and JS weight.
// Usage: npm run build && node scripts/check-diagrams.mjs
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const DIST = "dist";
const MAX_JS_BYTES = 100_000;
let failed = false;

const report = (ok, name, detail = "") => {
    if (ok === null) return console.log(`SKIP ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const readPage = (path) => {
    const file = join(DIST, path, "index.html");
    return existsSync(file) ? readFileSync(file, "utf8") : null;
};

const pages = {
    "ai-engineering": readPage("blogs/ai/ai-engineering"),
    // pdf2epub is a draft post that may not exist on every checkout
    pdf2epub: readPage("blogs/pdf2epub"),
};

const checkIslands = (pageName, expected) => {
    const html = pages[pageName];
    if (html === null) return report(null, `${pageName} islands`, "page not built");
    const islands = [...html.matchAll(/<astro-island\b[^>]*>/g)].map(([tag]) => ({
        component: tag.match(/component-url="[^"]*\/([A-Za-z0-9]+)[^"/]*"/)?.[1],
        client: tag.match(/\bclient="([a-z]+)"/)?.[1],
    }));
    const names = islands.map((i) => i.component).sort();
    const sameSet = JSON.stringify(names) === JSON.stringify([...expected].sort());
    const allVisible = islands.every((i) => i.client === "visible");
    report(
        sameSet && allVisible,
        `${pageName} islands`,
        islands.map((i) => `${i.component}:${i.client}`).join(", ") || "none",
    );
};

const checkSvg = (pageName, name, opener, viewBox) => {
    const html = pages[pageName];
    if (html === null) return report(null, name, "page not built");
    const re = new RegExp(`${opener}[^>]*>\\s*<svg[^>]*viewBox="${viewBox}"`);
    report(re.test(html), name);
};

checkIslands("ai-engineering", ["AiDiagramToolCall"]);
checkIslands("pdf2epub", ["PDF2EPUBPipeline"]);

checkSvg("ai-engineering", "static ai-1-1", 'id="ai-1-1"', "0 0 800 280");
checkSvg("ai-engineering", "static ai-1-2", 'id="ai-1-2"', "0 0 800 340");
checkSvg("ai-engineering", "static ai-1-4", 'id="ai-1-4"', "0 70 800 445");
checkSvg("ai-engineering", "static ai-1-5", 'id="ai-1-5"', "0 0 800 420");
checkSvg("pdf2epub", "static pdf-flowchart", 'class="pdf-flowchart[^"]*"', "0 0 760 1110");
checkSvg("ai-engineering", "ToolCall SSR svg", 'id="ai-1-3"', "0 0 800 730");

const dupes = Object.entries(pages).flatMap(([pageName, html]) => {
    if (html === null) return [];
    const ids = [...html.matchAll(/<marker\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
    return ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `${pageName}#${id}`);
});
report(dupes.length === 0, "unique marker ids", dupes.join(", "));

const astroDir = join(DIST, "_astro");
const large = readdirSync(astroDir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => ({ f, size: statSync(join(astroDir, f)).size }))
    .filter(({ size }) => size >= MAX_JS_BYTES);
report(large.length === 0, "no large JS chunk", large.map(({ f, size }) => `${f} ${size}B`).join(", "));

process.exit(failed ? 1 : 0);
