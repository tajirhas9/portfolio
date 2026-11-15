// End-to-end check that a post with math gets the KaTeX stylesheet, and one with `$` in
// code does not. No real post uses math yet, so this builds temporary fixture posts
// (.md and .mdx), runs check-fonts with REQUIRE_MATH=1, then removes them and rebuilds.
// Usage: node scripts/check-math.mjs
import { execSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const frontmatter = (title) => `---
layout: '../../layouts/BlogLayout.astro'
title: "${title}"
author: "fixture"
date: 2026-01-01
description: "Temporary math fixture"
category: "Tech"
---
`;
const body = "Inline $a^2 + b^2 = c^2$.\n\n$$\n\\int_0^1 x\\,dx = \\frac{1}{2}\n$$\n";
const fixtures = {
    "src/pages/blogs/zz-math-fixture-md.md": frontmatter("math fixture md") + "\n" + body,
    "src/pages/blogs/zz-math-fixture-mdx.mdx": frontmatter("math fixture mdx") + "\n" + body,
    "src/pages/blogs/zz-math-fixture-code.md": frontmatter("code fixture") + "\n```sh\necho $HOME $PATH\n```\n",
};

const run = (cmd, env = {}) => execSync(cmd, { stdio: "pipe", encoding: "utf8", env: { ...process.env, ...env } });
let failed = false;
try {
    for (const [path, text] of Object.entries(fixtures)) writeFileSync(path, text);
    run("npx astro build");
    try {
        process.stdout.write(run("node scripts/check-fonts.mjs", { REQUIRE_MATH: "1" }));
    } catch (e) {
        process.stdout.write(e.stdout ?? "");
        failed = true;
    }
    const fixtureMath = (slug) => readFileSync(`dist/blogs/${slug}/index.html`, "utf8");
    for (const slug of ["zz-math-fixture-md", "zz-math-fixture-mdx"]) {
        const ok = /class="katex/.test(fixtureMath(slug)) && /href="[^"]*katex[^"]*\.css"/.test(fixtureMath(slug));
        failed ||= !ok;
        console.log(`${ok ? "PASS" : "FAIL"} fixture ${slug} renders math and links KaTeX CSS`);
    }
    const codeOk = !/katex/.test(fixtureMath("zz-math-fixture-code"));
    failed ||= !codeOk;
    console.log(`${codeOk ? "PASS" : "FAIL"} fixture zz-math-fixture-code ($ in code) has no KaTeX`);
} finally {
    for (const path of Object.keys(fixtures)) rmSync(path, { force: true });
    run("npx astro build"); // leave dist/ without the fixtures
}
process.exit(failed ? 1 : 0);
