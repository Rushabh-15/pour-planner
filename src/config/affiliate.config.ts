/**
 * Affiliate configuration — the ONE place to switch monetization on.
 *
 * Ships OFF. With AFFILIATE_ENABLED = false (the default) the shopping list is
 * fully functional — copy, print and share all work and NO "Buy" buttons or ad
 * slots render anywhere.
 *
 * When you're ready:
 *   1. Set AFFILIATE_ENABLED = true.
 *   2. Paste your tag/affiliate id into AFFILIATE_TAG (or edit the templates).
 *   3. A tasteful "Buy" link renders next to each item whose category has a
 *      template below. Categories left as `null` simply show no link.
 *
 * Templates support two placeholders:
 *   {query} → the item's search query, URL-encoded (e.g. "vodka 1.75L handle")
 *   {tag}   → AFFILIATE_TAG
 */

import type { ShoppingCategory } from '../lib/types';

/** Master switch. Keep false until you have live affiliate accounts. */
export const AFFILIATE_ENABLED = false;

/** Your affiliate tag / associate id. Injected wherever a template uses {tag}. */
export const AFFILIATE_TAG = 'YOUR_TAG-20';

/** Text shown on the buy button. */
export const AFFILIATE_LABEL = 'Buy';

/**
 * Per-category link templates. `null` = no link for that category.
 * Example Amazon template:
 *   'https://www.amazon.com/s?k={query}&tag={tag}'
 */
export const AFFILIATE_LINKS: Record<ShoppingCategory, string | null> = {
  beer: null,
  wine: null,
  spirits: null,
  mixers: null,
  garnish: null,
  ice: null,
  cups: null,
  soft: null,
  water: null,
};

/**
 * Build the affiliate URL for a category + search query, or null when affiliate
 * links are disabled / not configured for that category.
 */
export function affiliateUrl(category: ShoppingCategory, query: string): string | null {
  if (!AFFILIATE_ENABLED) return null;
  const template = AFFILIATE_LINKS[category];
  if (!template) return null;
  return template
    .replaceAll('{query}', encodeURIComponent(query))
    .replaceAll('{tag}', encodeURIComponent(AFFILIATE_TAG));
}
