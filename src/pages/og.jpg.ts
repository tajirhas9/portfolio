import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { OG_IMAGE } from '../js/og-image.js';

// Social preview for every page (summary_large_image, 1.91:1). The profile photo is a tall
// portrait, so a centered crop lands on the torso: cut a full-width band starting 25% down
// instead, which frames the face with the dome behind it.
const SOURCE = 'src/assets/img/profile.webp';
const BAND_TOP = 0.25;

export const GET: APIRoute = async () => {
    const img = sharp(SOURCE);
    const { width = 0, height = 0 } = await img.metadata();
    const bandHeight = Math.round((width * OG_IMAGE.height) / OG_IMAGE.width);
    const top = Math.min(Math.round(height * BAND_TOP), height - bandHeight);
    const jpeg = await img
        .extract({ left: 0, top, width, height: bandHeight })
        .resize(OG_IMAGE.width, OG_IMAGE.height)
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer();
    return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
};
