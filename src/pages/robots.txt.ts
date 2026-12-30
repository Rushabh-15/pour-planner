import type { APIRoute } from 'astro';
import { SITE_URL } from '../config/site.config.mjs';

/** Built to /robots.txt, so the sitemap address follows SITE_URL. */
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap-index.xml\n`);
