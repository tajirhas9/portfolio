// Checks the built site (dist/) for crawlability: robots.txt, sitemap lastmod, canonical + OG meta.
// Usage: npm run build && node scripts/check-seo.mjs
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIST = "dist";
let failed = false;

const report = (ok, name, detail = "") => {
    if (ok === null) return console.log(`SKIP ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const read = (path) => (existsSync(join(DIST, path)) ? readFileSync(join(DIST, path), "utf8") : null);

// robots.txt
const robots = read("robots.txt");
if (robots === null) report(false, "robots.txt exists");
else {
    report(robots.split("\n")[0] === "User-agent: *", "robots.txt starts with User-agent", JSON.stringify(robots.split("\n")[0]));
    const sm = robots.match(/^Sitemap: (\S+)$/m)?.[1];
    report(!!sm && existsSync(join(DIST, new URL(sm).pathname)), "robots.txt Sitemap points to built file", sm ?? "missing");
    report(!/^Disallow:\s*\/\S*/m.test(robots), "robots.txt blocks nothing");
}

// og.jpg: JPEG at the size the layouts declare (1200x630)
const og = existsSync(join(DIST, "og.jpg")) ? readFileSync(join(DIST, "og.jpg")) : null;
if (og === null) report(false, "og.jpg built");
else {
    const isJpeg = og[0] === 0xff && og[1] === 0xd8;
    let w, h;
    for (let i = 2; isJpeg && i < og.length; ) {
        const marker = og[i + 1];
        if (marker >= 0xc0 && marker <= 0xc2) {
            h = og.readUInt16BE(i + 5);
            w = og.readUInt16BE(i + 7);
            break;
        }
        i += 2 + og.readUInt16BE(i + 2);
    }
    report(isJpeg && w === 1200 && h === 630, "og.jpg is 1200x630 JPEG", `${w}x${h}`);
}

// sitemap
const sitemap = read("sitemap-0.xml");
if (sitemap === null) report(false, "sitemap-0.xml exists");
else {
    const urls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
        loc: m[1].match(/<loc>(.*?)<\/loc>/)?.[1],
        lastmod: m[1].match(/<lastmod>(.*?)<\/lastmod>/)?.[1],
    }));
    report(urls.length > 0, "sitemap has urls", `${urls.length}`);
    for (const { loc, lastmod } of urls) {
        const path = new URL(loc).pathname;
        const html = read(join(path, "index.html"));
        if (html === null) {
            report(false, `${path} built`);
            continue;
        }
        if (path.startsWith("/blogs/"))
            report(!!lastmod && !isNaN(new Date(lastmod)), `${path} lastmod`, lastmod ?? "missing");
        const canon = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
        report(canon.length === 1 && canon[0] === loc, `${path} canonical`, canon.join(", ") || "missing");
        const ogUrl = html.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
        report(ogUrl === loc && /<meta property="og:title" content="[^"]+"/.test(html), `${path} og:title/og:url`);
        const ogImg = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];
        const imgFile = ogImg && join(DIST, new URL(ogImg).pathname);
        report(
            !!imgFile && ogImg.startsWith("https://") && /\.jpe?g$/.test(ogImg) && existsSync(imgFile),
            `${path} og:image is absolute, JPEG, built`,
            ogImg ?? "missing",
        );
        report(ogImg === new URL("/og.jpg", loc).href, `${path} og:image is shared /og.jpg`, ogImg ?? "missing");
        const card = html.match(/<meta name="twitter:card" content="([^"]*)"/)?.[1];
        report(card === "summary_large_image", `${path} twitter:card summary_large_image`, card ?? "missing");
    }
}

process.exit(failed ? 1 : 0);
