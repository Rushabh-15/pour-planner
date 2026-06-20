// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // Canonical origin — used for sitemap, canonical links, OG/Twitter URLs.
  site: 'https://howmuchbooze.com',
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
