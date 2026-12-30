/** Google Analytics settings. See src/components/Analytics.astro for how they're used. */

export const GA_ID = 'G-HZT3KKH9NF';

/**
 * The only query parameters Analytics may see, besides anything starting `utm_`.
 * An allowlist on purpose: a new calculator parameter stays private by default.
 */
export const AD_CLICK_IDS = [
  'gclid', 'gclsrc', 'gbraid', 'wbraid', 'dclid', 'gad_source', 'gad_campaignid', 'srsltid', // Google
  'fbclid', 'igshid', // Meta
  'msclkid', // Microsoft
  'ttclid', 'twclid', 'li_fat_id', 'epik', 'rdt_cid', 'ScCid', 'yclid',
];

/** How long a plan stays out of the address bar waiting for gtag.js to start. */
export const GTAG_WAIT_MS = 5000;
