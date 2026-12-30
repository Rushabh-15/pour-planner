// @ts-check
import { defineConfig } from 'astro/config';
import sitemap, { ChangeFreqEnum } from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { SITE_URL } from './src/config/site.config.mjs';

// These are noindex and must never reach crawlers, so keep them out of the
// generated sitemap. (Astro builds both to flat files: /404.html and /500.html.)
const SITEMAP_EXCLUDE = ['/404', '/500', '/error', '/analytics-frame'];

// https://astro.build/config
export default defineConfig({
  // Canonical origin — used for sitemap, canonical links, OG/Twitter URLs.
  site: SITE_URL,
  integrations: [
    sitemap({
      // Drop the noindex error routes; normalise so /500, /500/ and /404.html all match.
      filter: (page) => {
        const path = new URL(page).pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
        return !SITEMAP_EXCLUDE.includes(path);
      },
      // Per-page hints: the homepage leads, every other page sits a notch below.
      // No lastmod on purpose — this project doesn't tie page dates to the build
      // (see the legal "last updated" note in src/config/content.ts). changefreq
      // and priority are advisory; Google ignores them, but other crawlers read them.
      serialize(item) {
        item.changefreq = ChangeFreqEnum.MONTHLY;
        item.priority = item.url === `${SITE_URL}/` ? 1.0 : 0.7;
        return item;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
