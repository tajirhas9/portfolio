// Checks the built site (dist/) for font loading and KaTeX CSS scoping.
// Usage: npm run build && node scripts/check-fonts.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const DIST = "dist";
let failed = false;
// REQUIRE_MATH=1 (set by scripts/check-math.mjs): the math checks must run, a SKIP counts as FAIL
const requireMath = process.env.REQUIRE_MATH === "1";

const report = (ok, name, detail = "") => {
    if (ok === null) return console.log(`SKIP ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const walk = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name), ext) : d.name.endsWith(ext) ? [join(dir, d.name)] : []);

const cssCache = new Map();
const readCss = (href) => {
    const file = join(DIST, href.replace(/^\//, ""));
    if (!cssCache.has(file)) cssCache.set(file, existsSync(file) ? readFileSync(file, "utf8") : "");
    return cssCache.get(file);
};

const pages = walk(DIST, ".html").map((file) => {
    const html = readFileSync(file, "utf8");
    const linked = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)]
        .map((m) => m[0].match(/href="([^"]+)"/)?.[1])
        .filter((h) => h?.startsWith("/"));
    const inline = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
    const styleAttrs = [...html.matchAll(/\sstyle="([^"]*)"/g)].map((m) => m[1]).join("\n");
    return {
        file, html, linked,
        css: linked.map(readCss).join("\n") + "\n" + inline,
        styleAttrs,
        hasMath: html.includes('class="katex'),
    };
});

const hasKatexCss = (css) => /\.katex\b/.test(css);

// KaTeX CSS only where math is rendered
const extra = pages.filter((p) => !p.hasMath && hasKatexCss(p.css)).map((p) => p.file);
report(extra.length === 0, "katex only on math pages", extra.join(", "));

const mathPages = pages.filter((p) => p.hasMath);
if (mathPages.length === 0) report(requireMath ? false : null, "katex on math pages", "no page renders math");
else {
    const missing = mathPages.filter((p) => !hasKatexCss(p.css)).map((p) => p.file);
    report(missing.length === 0, "katex on math pages", missing.join(", ") || `${mathPages.length} page(s)`);
}

// every url() inside KaTeX CSS files resolves to a file in dist/
const katexCssFiles = [...new Set(pages.flatMap((p) => p.linked))].filter((h) => hasKatexCss(readCss(h)));
if (katexCssFiles.length === 0) report(requireMath ? false : null, "katex font urls resolve", "no KaTeX stylesheet linked");
else {
    const broken = katexCssFiles.flatMap((href) => [...readCss(href).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
        .map((m) => m[1]).filter((u) => !u.startsWith("data:"))
        .filter((u) => {
            const path = u.startsWith("/") ? join(DIST, u) : resolve(dirname(join(DIST, href)), u);
            return !existsSync(path.split(/[?#]/)[0]);
        })
        .map((u) => `${href} -> ${u}`));
    report(broken.length === 0, "katex font urls resolve", broken.slice(0, 5).join(", ") || `${katexCssFiles.length} stylesheet(s)`);
}

// every var(--font-x) used without a fallback value is defined on that page
const undefinedVars = pages.flatMap((p) => {
    const used = new Set([...(p.css + p.styleAttrs).matchAll(/var\(\s*(--font-[a-z0-9-]+)\s*\)/g)].map((m) => m[1]));
    return [...used].filter((v) => !new RegExp(`${v}\\s*:`).test(p.css)).map((v) => `${p.file}:${v}`);
});
report(undefinedVars.length === 0, "font vars defined", undefinedVars.join(", "));

// font preloads on home and a blog post
const fontPreloads = (rel) => {
    const p = pages.find((x) => x.file === join(DIST, rel));
    return p ? [...p.html.matchAll(/<link\b[^>]*rel="preload"[^>]*>/g)].filter((m) => /as="font"/.test(m[0])).length : 0;
};
const homeN = fontPreloads("index.html"), postN = fontPreloads("blogs/ai/ai-engineering/index.html");
report(homeN > 0 && postN > 0, "font preloads", `home ${homeN}, ai post ${postN}`);

// no references to the old public/fonts/ paths
const legacy = [...pages.map((p) => [p.file, p.html]), ...walk(DIST, ".css").map((f) => [f, readFileSync(f, "utf8")])]
    .flatMap(([f, text]) => [...text.matchAll(/(?<!_astro)\/fonts\/[^"')\s]+/g)].map((m) => `${f}:${m[0]}`));
report(legacy.length === 0, "no legacy /fonts/ refs", legacy.slice(0, 5).join(", "));

process.exit(failed ? 1 : 0);
