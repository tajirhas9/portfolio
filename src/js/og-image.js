// Social preview (og:image) shared by every page; rendered by src/pages/og.jpg.ts.
export const OG_IMAGE = { path: "/og.jpg", width: 1200, height: 630, alt: "Syed Tajir Hasnain" };

export function ogImage(site) {
    return { ...OG_IMAGE, src: new URL(OG_IMAGE.path, site).href };
}
