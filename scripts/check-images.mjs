// Checks the built site (dist/) for optimized raster images.
// Usage: npm run build && node scripts/check-images.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIST = "dist";
let failed = false;

const report = (ok, name, detail = "") => {
    if (ok === null) return console.log(`SKIP ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const pages = {
    index: "",
    homelab: "blogs/homelab",
    "muslim.nvim": "blogs/muslim.nvim",
    "nvim-flutter": "blogs/nvim-flutter",
    // pdf2epub may be missing on checkouts without the post
    pdf2epub: "blogs/pdf2epub",
};

const readPage = (path) => {
    const file = join(DIST, path, "index.html");
    return existsSync(file) ? readFileSync(file, "utf8") : null;
};

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const imgTags = (html) => [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
const isRaster = (tag) => !attr(tag, "src")?.endsWith(".svg");

for (const [name, path] of Object.entries(pages)) {
    const html = readPage(path);
    if (html === null) {
        report(null, `${name} img dimensions`, "page not built");
        report(null, `${name} img srcset`, "page not built");
        continue;
    }
    const imgs = imgTags(html).filter(isRaster);
    const noDims = imgs.filter((t) => !/^\d+$/.test(attr(t, "width") ?? "") || !/^\d+$/.test(attr(t, "height") ?? ""));
    report(imgs.length > 0 && noDims.length === 0, `${name} img dimensions`,
        noDims.map((t) => attr(t, "src")).join(", ") || `${imgs.length} img`);

    const optimized = imgs.filter((t) => attr(t, "src")?.startsWith("/_astro/"));
    const noSrcset = optimized.filter((t) => !attr(t, "srcset"));
    report(optimized.length > 0 && optimized.length === imgs.length && noSrcset.length === 0, `${name} img srcset`,
        `${optimized.length}/${imgs.length} via /_astro/` + (noSrcset.length ? `, missing srcset: ${noSrcset.map((t) => attr(t, "src")).join(", ")}` : ""));
}

// every built HTML file
const htmlFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? htmlFiles(join(dir, d.name)) : d.name.endsWith(".html") ? [join(dir, d.name)] : []);
const stale = htmlFiles(DIST).flatMap((f) =>
    [...readFileSync(f, "utf8").matchAll(/src="(\/img\/[^"]+)"/g)].map((m) => m[1]).filter((s) => !s.endsWith(".svg")).map((s) => `${f}:${s}`));
report(stale.length === 0, "no stale /img refs", stale.join(", "));

const index = readPage(pages.index);
const avatar = index?.match(/id="avatar"[^>]*>\s*<img\b[^>]*>/)?.[0];
report(
    !!avatar && attr(avatar, "fetchpriority") === "high" && attr(avatar, "loading") !== "lazy" && /\s2x/.test(attr(avatar, "srcset") ?? ""),
    "avatar priority",
    avatar ? `fetchpriority=${attr(avatar, "fetchpriority")} loading=${attr(avatar, "loading")} srcset=${attr(avatar, "srcset") ?? "-"}` : "avatar img not found",
);

const pdf = readPage(pages.pdf2epub);
if (pdf === null) report(null, "pdf2epub hero eager", "page not built");
else {
    const hero = imgTags(pdf.slice(pdf.indexOf("<article"))).filter(isRaster)[0];
    report(!!hero && attr(hero, "loading") !== "lazy", "pdf2epub hero eager", hero ? `loading=${attr(hero, "loading")}` : "no img");
}

process.exit(failed ? 1 : 0);
