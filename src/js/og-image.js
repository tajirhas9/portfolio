// Social preview (og:image) for every page: a square JPEG crop of the profile photo.
// Social crawlers don't all read WebP, so output is JPEG.
import { getImage } from "astro:assets";
import profile from "../assets/img/profile.webp";

export async function ogImage(site) {
    const result = await getImage({
        src: profile,
        width: 600,
        height: 600,
        fit: "cover",
        position: "center",
        format: "jpg",
        quality: 80,
    });
    return {
        src: new URL(result.src, site).href,
        width: result.attributes.width,
        height: result.attributes.height,
        alt: "Syed Tajir Hasnain",
    };
}
