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
import { SITE_HOST, SITE_NAME } from '../config/site.config.mjs';
import { money, num, plural } from './format';
import type { CalcResult, KegComparison } from './types';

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
  // When there's nothing to pour yet (no guests / no duration) the shopping list
  // shows a prompt; keep the breakdown consistent instead of listing stray water.
  if (r.empty) {
    return `<p class="text-sm text-body">Nothing to pour yet.</p>`;
  }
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

/**
 * One fair, plain-language keg-vs-cans sentence, shared by the screen panel and
 * the print sheet so they never drift. Below a keg's worth it says how many
 * beers the keg overshoots; at a keg or more it compares equal beer counts.
 * All values are numbers (no user input), so the text is safe to inject.
 */
export function kegSummary(k: KegComparison): string {
  if (k.overflow > 0) {
    const verdict =
      k.cheaper === 'keg'
        ? `Even so, the keg comes out about ${money(k.savings)} cheaper.`
        : `Cans/cases cover just what you need for about ${money(k.cansCost)} — roughly ${money(
            k.savings,
          )} less.`;
    return `A half-barrel keg pours ≈ ${num(k.kegServings)} beers — about ${num(
      k.overflow,
    )} more than your ≈ ${num(k.needed)} — for about ${money(k.kegCost)}. ${verdict}`;
  }
  const plan =
    k.remainder > 0
      ? `${num(k.kegCount)} half-barrel ${plural(k.kegCount, 'keg')} (≈ ${num(
          k.kegServings,
        )} beers) plus ≈ ${num(k.remainder)} in cans`
      : `${num(k.kegCount)} half-barrel ${plural(k.kegCount, 'keg')} (≈ ${num(k.kegServings)} beers)`;
  const verdict =
    k.cheaper === 'keg'
      ? `A keg saves roughly ${money(k.savings)}.`
      : `Cans/cases are cheaper by roughly ${money(k.savings)}.`;
  return `${plan} runs about ${money(k.kegCost)}, versus about ${money(
    k.cansCost,
  )} all in cans/cases. ${verdict}`;
}

/** Keg-vs-cans comparison panel, or '' when a keg isn't worth suggesting. */
export function renderKeg(r: CalcResult): string {
  const k = r.kegComparison;
  if (!k) return '';
  return `<div class="mt-4 rounded-lg border border-hairline bg-canvas-soft p-4">
    <p class="font-mono text-xs uppercase tracking-wide text-mute">Keg vs cans</p>
    <p class="mt-1.5 text-sm text-body">${kegSummary(k)}</p>
    <p class="mt-1 text-xs text-mute">A keg needs a tap rental and a deposit, but pours with far fewer cans and cups to haul.</p>
  </div>`;
}

/** Today's date, long form, e.g. "June 20, 2026" — for the print header. */
export function printDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

/**
 * Inner HTML for the print-only shopping sheet.
 *
 * The on-screen results card is a responsive island that fights a paper layout,
 * so for print we render a dedicated, flat, full-width black-on-white document
 * from the SAME CalcResult — server-rendered on first paint and rebuilt
 * client-side on every change, exactly like the other result regions. The CSS
 * that reveals it (and the page-break rules) lives in global.css → @media print.
 */
export function renderPrintSheet(r: CalcResult, generatedOn: string): string {
  const summary = escapeHtml(summaryLine(r));
  const total = num(r.breakdown.totalDrinks);

  // By-category tiles — number stacked over label, so a value can never collide
  // with its label the way the screen card did when squeezed onto paper.
  const cats: Array<[string, number]> = [
    ['Beers', r.breakdown.beers],
    ['Glasses of wine', r.breakdown.wineGlasses],
    ['Cocktails', r.breakdown.cocktails],
    ['Soft drinks', r.breakdown.softDrinks],
    ['Water', r.breakdown.waters],
  ];
  const catsHtml = r.empty
    ? ''
    : cats
        .filter(([, n]) => n > 0)
        .map(
          ([label, n]) => `<div class="print-cat">
        <span class="print-cat-num">${num(n)}</span>
        <span class="print-cat-label">${escapeHtml(label)}</span>
      </div>`,
        )
        .join('');

  // Shopping list — a tick box, the item + price on the first line, the pack
  // detail + note muted on the second. Each row avoids splitting across pages.
  const itemsHtml =
    r.empty || r.shopping.length === 0
      ? `<p class="print-empty">Add guests and a duration to build your shopping list.</p>`
      : r.shopping
          .map((item) => {
            const sub = [item.packs, item.note]
              .filter(Boolean)
              .map((s) => escapeHtml(s as string))
              .join('  ·  ');
            return `<div class="print-item">
              <span class="print-check" aria-hidden="true"></span>
              <div class="print-item-main">
                <div class="print-item-top">
                  <span class="print-item-name">${escapeHtml(item.label)}</span>
                  <span class="print-item-price">${money(item.estCost)}</span>
                </div>
                <div class="print-item-sub">${sub}</div>
              </div>
            </div>`;
          })
          .join('');

  const k = r.kegComparison;
  const kegHtml = k
    ? `<div class="print-block print-avoid print-keg">
        <p class="print-block-title">Keg vs cans</p>
        <p>${kegSummary(k)}</p>
      </div>`
    : '';

  return `
    <div class="print-head print-avoid">
      <div class="print-head-row">
        <div>
          <p class="print-brand">${escapeHtml(SITE_NAME)}</p>
          <p class="print-title">Party Shopping List</p>
        </div>
        <div class="print-total-wrap">
          <span class="print-total">${total}</span>
          <span class="print-total-label">total drinks</span>
        </div>
      </div>
      <p class="print-summary">${summary}</p>
      <p class="print-generated">Generated on ${escapeHtml(generatedOn)}</p>
    </div>

    ${
      catsHtml
        ? `<div class="print-block print-avoid">
      <p class="print-block-title">By category</p>
      <div class="print-cats">${catsHtml}</div>
    </div>`
        : ''
    }

    <div class="print-block">
      <p class="print-block-title">Shopping list</p>
      <div class="print-list">${itemsHtml}</div>
    </div>

    ${kegHtml}

    <div class="print-block print-avoid">
      <div class="print-cost">
        <span class="print-cost-label">Estimated cost</span>
        <span class="print-cost-val">${money(r.estCostLow)}–${money(r.estCostHigh)}</span>
      </div>
      <p class="print-cost-note">Rough estimate — prices vary by region &amp; brand.</p>
    </div>

    <div class="print-footer">
      <span>${escapeHtml(SITE_HOST)}</span>
      <span>Please drink responsibly.</span>
    </div>
  `;
}
