// @ts-check
/**
 * What the site is called and where it lives.
 *
 * SITE_URL is the ONE place to change when it gets its own domain:
 * canonical links, sitemap, robots.txt, social tags, the printed and copied
 * lists, and the check that keeps Analytics to the live site all read this.
 *
 * Plain .mjs so astro.config.mjs and the test scripts can import it too.
 */

export const SITE_NAME = 'Pour Planner';

/** Origin only: https, no trailing slash. */
export const SITE_URL = 'https://pour-planner.rushabhchiparikar5.workers.dev';

/** The same address without https://, as printed and copied lists show it. */
export const SITE_HOST = new URL(SITE_URL).host;
