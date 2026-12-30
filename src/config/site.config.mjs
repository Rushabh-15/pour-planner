// @ts-check
/**
 * Where the site lives. The ONE place to change when it gets its own domain:
 * canonical links, sitemap, robots.txt, social tags, the printed and copied
 * lists, and the check that keeps Analytics to the live site all read this.
 *
 * Plain .mjs so astro.config.mjs and the test scripts can import it too.
 */

/** Origin only: https, no trailing slash. */
export const SITE_URL = 'https://howmuchbooze.rushabhchiparikar5.workers.dev';

/** The same address without https://, as printed and copied lists show it. */
export const SITE_HOST = new URL(SITE_URL).host;
