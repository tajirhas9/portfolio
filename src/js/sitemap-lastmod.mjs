// Builds a URL -> Date map of blog post last-modified dates for @astrojs/sitemap's serialize hook.
// Uses frontmatter `updated:` when present, else `date:`. Pages without a reliable date get no lastmod.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const BLOG_DIR = "src/pages/blogs";

const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : /\.mdx?$/.test(e.name) ? [join(dir, e.name)] : [],
    );

const frontmatterDate = (src) => {
    const fm = src.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
    const raw = (fm.match(/^updated:\s*(.+)$/m) ?? fm.match(/^date:\s*(.+)$/m))?.[1];
    const d = raw ? new Date(raw.trim().replace(/^["']|["']$/g, "")) : null;
    return d && !isNaN(d) ? d : null;
};

export function blogLastmod(site) {
    const map = new Map();
    let newest = null;
    for (const file of walk(BLOG_DIR)) {
        const d = frontmatterDate(readFileSync(file, "utf8"));
        if (!d) continue;
        const slug = relative(BLOG_DIR, file).replace(/\\/g, "/").replace(/\.mdx?$/, "");
        map.set(new URL(`/blogs/${slug}/`, site).href, d);
        if (!newest || d > newest) newest = d;
    }
    if (newest) map.set(new URL("/blogs/", site).href, newest);
    return map;
}
