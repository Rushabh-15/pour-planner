/**
 * Generates static social/app images from inline SVG using sharp (already a
 * dependency of Astro). Runs automatically on `prebuild`. Failures are
 * non-fatal so a host build never breaks over an image.
 *
 *   - public/og.png            1200×630 Open Graph / Twitter card
 *   - public/apple-touch-icon.png  180×180 iOS home-screen icon
 */
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SITE_NAME } from '../src/config/site.config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

// Reusable martini-glass mark (32×32 coordinate space).
const glass = (stroke, sw) => `
  <path d="M6 8 L26 8 L16 18 Z" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16 18 V26" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M10 26 H22" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="20.5" cy="11.5" r="1.8" fill="#ff0080"/>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="g1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ff0080" stop-opacity="0.85"/><stop offset="100%" stop-color="#ff0080" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#00dfd8" stop-opacity="0.8"/><stop offset="100%" stop-color="#00dfd8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g3" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#7928ca" stop-opacity="0.7"/><stop offset="100%" stop-color="#7928ca" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g4" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#f9cb28" stop-opacity="0.7"/><stop offset="100%" stop-color="#f9cb28" stop-opacity="0"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="40"/></filter>
  </defs>

  <rect width="1200" height="630" fill="#ffffff"/>
  <g filter="url(#blur)">
    <circle cx="1010" cy="120" r="230" fill="url(#g3)"/>
    <circle cx="1180" cy="300" r="220" fill="url(#g1)"/>
    <circle cx="960" cy="-10" r="200" fill="url(#g2)"/>
    <circle cx="1140" cy="40" r="160" fill="url(#g4)"/>
  </g>

  <text x="80" y="120" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="26" letter-spacing="4" font-weight="600" fill="#767676">PARTY ALCOHOL CALCULATOR</text>

  <text x="78" y="258" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="104" font-weight="800" letter-spacing="-4" fill="#171717">How much alcohol</text>
  <text x="78" y="372" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="104" font-weight="800" letter-spacing="-4" fill="#171717">for your party?</text>

  <text x="80" y="450" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="36" font-weight="400" fill="#4d4d4d">Guests + hours &#8594; an exact, ready-to-shop list.</text>
  <text x="80" y="512" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="27" font-weight="500" letter-spacing="2" fill="#888888">BEER · WINE · SPIRITS · MIXERS · ICE · CUPS</text>

  <g transform="translate(80,548) scale(2.0)">${glass('#171717', 2.2)}</g>
  <text x="155" y="588" font-family="'Inter','Helvetica Neue',Arial,sans-serif" font-size="30" font-weight="700" fill="#171717">${SITE_NAME}</text>
</svg>`;

const touchSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <rect width="180" height="180" rx="40" fill="#171717"/>
  <g transform="translate(34,32) scale(3.5)">${glass('#ffffff', 2.2)}</g>
</svg>`;

async function main() {
  const { default: sharp } = await import('sharp');
  await sharp(Buffer.from(ogSvg)).png().toFile(join(pub, 'og.png'));
  await sharp(Buffer.from(touchSvg)).png().toFile(join(pub, 'apple-touch-icon.png'));
  // A 32×32 PNG fallback some crawlers prefer over .ico.
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ffffff"/>${glass('#171717', 2.2)}</svg>`))
    .png()
    .toFile(join(pub, 'favicon-32.png'));
  console.log('✓ Generated og.png, apple-touch-icon.png, favicon-32.png');
}

main().catch((err) => {
  // Leave any existing committed images in place; never fail the build.
  console.warn('⚠ OG image generation skipped:', err?.message ?? err);
  process.exit(0);
});
