// @ts-check
import { defineConfig, fontProviders } from "astro/config";

import vue from "@astrojs/vue";

import sitemap from "@astrojs/sitemap";

import mdx from "@astrojs/mdx";

import expressiveCode from "astro-expressive-code";
import { pluginCollapsibleSections } from '@expressive-code/plugin-collapsible-sections'
import { pluginLineNumbers } from '@expressive-code/plugin-line-numbers'
import { unified } from "@astrojs/markdown-remark";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkMathFlag from "./src/js/remark-math-flag.mjs";
import { blogLastmod } from "./src/js/sitemap-lastmod.mjs";

const SITE = "https://tajirhasnain.com";
const lastmod = blogLastmod(SITE);

// https://astro.build/config
export default defineConfig({
    site: SITE, // Public URL without port
    base: "/",
    compressHTML: true,
    fonts: [
        {
            provider: fontProviders.local(),
            name: "Roboto",
            cssVariable: "--font-roboto",
            fallbacks: ["sans-serif"],
            options: {
                variants: [{ src: ["./src/assets/fonts/roboto.woff2"], weight: "normal", style: "normal", display: "swap" }],
            },
        },
        {
            provider: fontProviders.local(),
            name: "Ubuntu Mono",
            cssVariable: "--font-ubuntu-mono",
            fallbacks: ["monospace"],
            options: {
                variants: [{ src: ["./src/assets/fonts/ubuntu-mono.woff2"], weight: "normal", style: "normal", display: "swap" }],
            },
        },
        {
            provider: fontProviders.local(),
            name: "Bitter",
            cssVariable: "--font-bitter",
            fallbacks: ["serif"],
            options: {
                variants: [{ src: ["./src/assets/fonts/bitter.woff2"], weight: "normal", style: "normal", display: "swap" }],
            },
        },
        {
            provider: fontProviders.local(),
            name: "Libre Caslon",
            cssVariable: "--font-libre-caslon",
            fallbacks: ["sans-serif"],
            options: {
                variants: [{ src: ["./src/assets/fonts/libre-caslon.woff2"], weight: "normal", style: "normal", display: "swap" }],
            },
        },
    ],
    markdown: {
        processor: unified({
            remarkPlugins: [remarkMath, remarkMathFlag],
            rehypePlugins: [rehypeKatex],
        }),
    },
    integrations: [vue(), sitemap({
        filter: (page) => !/\/(404|drafts?)(\/|$)/.test(new URL(page).pathname),
        serialize(item) {
            const d = lastmod.get(item.url);
            if (d) item.lastmod = d.toISOString();
            return item;
        },
    }), expressiveCode({
        plugins: [pluginCollapsibleSections(), pluginLineNumbers()],
        themes: ['one-dark-pro', 'solarized-light'],
    }), mdx()],
    i18n: {
        locales: ["bn", "en"],
        defaultLocale: "en",
    },
});
