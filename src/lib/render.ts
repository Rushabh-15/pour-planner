/**
 * HTML builders for the dynamic result regions.
 *
 * These are the SINGLE source of markup for the shopping list / breakdown / keg
 * panel: Astro injects them on first paint (set:html) and the client script
 * re-runs them on every input change (innerHTML). Any user-derived text (the
 * signature cocktail name) is escaped here, so set:html stays safe.
 */

import {
  AFFILIATE_ENABLED,
  AFFILIATE_LABEL,
  affiliateUrl,
} from '../config/affiliate.config';
import { PRESETS } from '../config/calculator.config';
import { money, num, plural } from './format';
import type { CalcResult } from './types';

export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

/** Plain-text one-liner describing the event (screen + print + a11y). */
export function summaryLine(r: CalcResult): string {
  const preset = PRESETS.find((p) => p.id === r.inputs.preset);
  const parts = [
    preset ? preset.label : null,
    `${num(r.inputs.guests)} ${plural(r.inputs.guests, 'guest')}`,
    `${r.inputs.hours} ${plural(r.inputs.hours, 'hr')}`,
  ];
  if (r.inputs.nonDrinkers > 0) {
    parts.push(`${num(r.inputs.nonDrinkers)} non-drinker${r.inputs.nonDrinkers === 1 ? '' : 's'}`);
  }
  return parts.filter(Boolean).join('  ·  ');
}

/** The <li> rows for the shopping list (hero output). */
export function renderShoppingList(r: CalcResult): string {
  if (r.empty || r.shopping.length === 0) {
    return `<li class="py-8 text-center text-body">Add guests and a duration to build your shopping list.</li>`;
  }

  return r.shopping
    .map((item) => {
      const url = AFFILIATE_ENABLED ? affiliateUrl(item.category, item.query) : null;
      const buy = url
        ? `<a class="mt-1.5 inline-flex items-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-canvas-soft-2" href="${escapeHtml(
            url,
          )}" target="_blank" rel="nofollow sponsored noopener">${escapeHtml(AFFILIATE_LABEL)}</a>`
        : '';
      const note = item.note
        ? `<p class="mt-0.5 text-xs text-mute">${escapeHtml(item.note)}</p>`
        : '';
      return `<li class="flex items-start justify-between gap-4 border-b border-hairline py-3.5 last:border-0">
        <div class="min-w-0">
          <p class="font-medium text-ink">${escapeHtml(item.label)}</p>
          <p class="text-sm text-body">${escapeHtml(item.packs)}</p>
          <p class="mt-0.5 text-xs text-mute">${escapeHtml(item.detail)}</p>
          ${note}
        </div>
        <div class="shrink-0 text-right">
          <p class="text-sm tabular-nums text-body">${money(item.estCost)}</p>
          ${buy}
        </div>
      </li>`;
    })
    .join('');
}

/**
 * Quick-pick chips of popular signature cocktails for the chosen event.
 * Server-rendered on first paint and rebuilt client-side when the event or the
 * typed name changes. The one whose name matches the current input is marked
 * selected. Cocktail names come from config (trusted) but are escaped anyway.
 */
export function renderCocktailSuggestions(cocktails: string[], selected: string): string {
  const sel = selected.trim().toLowerCase();
  return cocktails
    .map((name) => {
      const isSel = name.toLowerCase() === sel;
      const state = isSel
        ? 'border-accent bg-accent text-on-accent'
        : 'border-hairline bg-canvas text-ink hover:bg-canvas-soft-2';
      return `<button type="button" data-cocktail="${escapeHtml(name)}" aria-pressed="${isSel}" class="inline-flex items-center rounded-full border px-3 py-1 text-sm font-medium transition-colors ${state}">${escapeHtml(
        name,
      )}</button>`;
    })
    .join('');
}

/** Compact "drinks by category" chips. */
export function renderBreakdown(r: CalcResult): string {
  const b = r.breakdown;
  const rows: Array<[string, number]> = [
    ['Beers', b.beers],
    ['Glasses of wine', b.wineGlasses],
    ['Cocktails', b.cocktails],
    ['Soft drinks', b.softDrinks],
    ['Water', b.waters],
  ];
  const visible = rows.filter(([, n]) => n > 0);
  if (visible.length === 0) {
    return `<p class="text-sm text-body">Nothing to pour yet.</p>`;
  }
  return visible
    .map(
      ([label, n]) => `<div class="flex items-center justify-between rounded-md bg-canvas-soft px-3 py-2">
        <span class="text-sm text-body">${escapeHtml(label)}</span>
        <span class="text-sm font-semibold tabular-nums text-ink">${num(n)}</span>
      </div>`,
    )
    .join('');
}

/** Keg-vs-cans comparison panel, or '' when a keg isn't worth suggesting. */
export function renderKeg(r: CalcResult): string {
  const k = r.kegComparison;
  if (!k) return '';
  const verdict =
    k.cheaper === 'keg'
      ? `A keg saves roughly ${money(k.savings)}.`
      : `Cans/bottles are cheaper here by roughly ${money(k.savings)}.`;
  return `<div class="mt-4 rounded-lg border border-hairline bg-canvas-soft p-4">
    <p class="font-mono text-xs uppercase tracking-wide text-mute">Keg vs cans</p>
    <p class="mt-1.5 text-sm text-body">${num(k.kegCount)} half-barrel ${plural(
      k.kegCount,
      'keg',
    )} (≈ ${num(k.kegServings)} beers) at about ${money(k.kegCost)}, versus about ${money(
      k.cansCost,
    )} in cans. ${verdict}</p>
    <p class="mt-1 text-xs text-mute">A keg usually needs a tap rental and a deposit.</p>
  </div>`;
}
