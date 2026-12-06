import type { APIRoute } from 'astro';

// Allow every crawler (search and AI alike); assets under /_astro stay crawlable so pages render for indexing.
const getRobotsTxt = (sitemapURL: URL) => `User-agent: *
Allow: /

Sitemap: ${sitemapURL.href}
`;

export const GET: APIRoute = ({ site }) => {
    const sitemapURL = new URL('sitemap-index.xml', site);
    return new Response(getRobotsTxt(sitemapURL), {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
};
