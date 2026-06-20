/**
 * Calculator controller — the only hydrating island on the page.
 *
 * Progressive enhancement: the form + a default result are already in the HTML
 * (server-rendered). This script wires the inputs to the shared calculation
 * engine, re-renders the result regions live, keeps the URL in sync for
 * sharing, and powers copy / print / share. No framework, no storage.
 */

import { calculate } from '../lib/calculator';
import { decode, encode, sanitizeInputs } from '../lib/url';
import {
  renderShoppingList,
  renderBreakdown,
  renderKeg,
  renderCocktailSuggestions,
  summaryLine,
} from '../lib/render';
import { toPlainText } from '../lib/plaintext';
import { money, num } from '../lib/format';
import { PRESETS, inputsForPreset } from '../config/calculator.config';
import { cocktailsForPreset } from '../config/cocktails.config';
import type { CalcResult, CalculatorInputs, DrinkMix, Intensity, Mode, PresetId } from '../lib/types';

const form = document.getElementById('calc-form') as HTMLFormElement | null;
if (form) {
  // ── element refs ────────────────────────────────────────────────────────
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const guestsEl = $('guests') as HTMLInputElement;
  const hoursEl = $('hours') as HTMLInputElement;
  const nonDrinkersEl = $('nonDrinkers') as HTMLInputElement;
  const presetEl = $('preset') as HTMLSelectElement;
  const blurbEl = $('preset-blurb') as HTMLParagraphElement;
  const sigToggle = $('sig-toggle') as HTMLInputElement;
  const sigNameEl = $('sig-name') as HTMLInputElement;
  const advancedGroup = form.querySelector('[data-group="advanced"]') as HTMLElement;
  const sigNameGroup = form.querySelector('[data-group="sig-name"]') as HTMLElement;
  const sigSuggestionsEl = $('sig-suggestions') as HTMLElement;
  const mixTotalEl = $('mix-total') as HTMLElement;

  const shoppingEl = $('shopping-list') as HTMLElement;
  const breakdownEl = $('breakdown') as HTMLElement;
  const kegEl = $('keg') as HTMLElement;
  const statusEl = $('action-status') as HTMLElement;

  const MIX_IDS = ['beer', 'wine', 'spirits'] as const;
  type MixId = (typeof MIX_IDS)[number];
  const mixSlider = (id: MixId) => $(`mix-${id}`) as HTMLInputElement;
  const mixOut = (id: MixId) => $(`out-${id}`) as HTMLElement;

  let lastResult: CalcResult;
  let current: CalculatorInputs;

  // ── radios ────────────────────────────────────────────────────────────────
  const getRadio = (name: string): string =>
    (form.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null)?.value ?? '';
  const setRadio = (name: string, value: string) => {
    const el = form.querySelector(
      `input[name="${name}"][value="${value}"]`,
    ) as HTMLInputElement | null;
    if (el) el.checked = true;
  };

  // ── read DOM → inputs (sanitized) ──────────────────────────────────────────
  function readForm(): CalculatorInputs {
    return sanitizeInputs({
      mode: (getRadio('mode') || 'custom') as Mode,
      guests: parseInt(guestsEl.value, 10),
      hours: parseFloat(hoursEl.value),
      preset: presetEl.value as PresetId,
      intensity: (getRadio('intensity') || 'moderate') as Intensity,
      mix: {
        beer: parseInt(mixSlider('beer').value, 10),
        wine: parseInt(mixSlider('wine').value, 10),
        spirits: parseInt(mixSlider('spirits').value, 10),
      },
      signatureCocktail: sigToggle.checked,
      signatureName: sigNameEl.value,
      nonDrinkers: parseInt(nonDrinkersEl.value, 10),
    });
  }

  // ── write inputs → DOM (used on load + preset apply) ───────────────────────
  function writeForm(s: CalculatorInputs) {
    setRadio('mode', s.mode);
    guestsEl.value = String(s.guests);
    hoursEl.value = String(s.hours);
    presetEl.value = s.preset;
    setRadio('intensity', s.intensity);
    nonDrinkersEl.value = String(s.nonDrinkers);
    sigToggle.checked = s.signatureCocktail;
    sigNameEl.value = s.signatureName;
    setMixUI(s.mix);
  }

  function setMixUI(mix: DrinkMix) {
    let sum = 0;
    for (const id of MIX_IDS) {
      const v = mix[id];
      sum += v;
      mixSlider(id).value = String(v);
      mixSlider(id).setAttribute('aria-valuetext', `${v}%`);
      mixOut(id).textContent = `${v}%`;
    }
    mixTotalEl.textContent = `Total ${sum}%`;
  }

  function setPresetBlurb() {
    const p = PRESETS.find((x) => x.id === presetEl.value);
    blurbEl.textContent = p ? p.blurb : 'Custom mix — tune everything below.';
  }

  // ── visibility by mode ─────────────────────────────────────────────────────
  function applyVisibility() {
    const mode = getRadio('mode') as Mode;
    advancedGroup.hidden = mode === 'quick';
    // Name + cocktail suggestions appear whenever a signature drink is enabled
    // (the toggle only lives in Custom Mix / Build Your Bar — hidden in Quick).
    sigNameGroup.hidden = !sigToggle.checked;
  }

  /** Rebuild the event-specific cocktail quick-picks, highlighting the chosen one. */
  function refreshSuggestions() {
    sigSuggestionsEl.innerHTML = renderCocktailSuggestions(
      cocktailsForPreset(current.preset),
      current.signatureName,
    );
  }

  // ── render results ──────────────────────────────────────────────────────────
  function render() {
    current = readForm();
    lastResult = calculate(current);
    $('out-total').textContent = num(lastResult.breakdown.totalDrinks);
    $('out-cost').textContent = `${money(lastResult.estCostLow)}–${money(lastResult.estCostHigh)}`;
    $('out-formula').textContent = lastResult.formula;
    $('out-summary').textContent = summaryLine(lastResult);
    shoppingEl.innerHTML = renderShoppingList(lastResult);
    breakdownEl.innerHTML = renderBreakdown(lastResult);
    kegEl.innerHTML = renderKeg(lastResult);
    refreshSuggestions();
    syncUrl();
  }

  // ── URL sync (debounced; replaceState so we don't spam history) ────────────
  let urlTimer = 0;
  function syncUrl() {
    window.clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const url = `${location.pathname}?${encode(current)}`;
      history.replaceState(null, '', url);
    }, 250);
  }

  // ── mix reconciliation (always totals 100) ─────────────────────────────────
  function onMixInput(changed: MixId) {
    const v = Math.min(100, Math.max(0, parseInt(mixSlider(changed).value, 10) || 0));
    const others = MIX_IDS.filter((i) => i !== changed) as MixId[];
    const a = parseInt(mixSlider(others[0]).value, 10) || 0;
    const b = parseInt(mixSlider(others[1]).value, 10) || 0;
    const remain = 100 - v;
    const sum = a + b;
    let na: number;
    if (sum <= 0) na = Math.floor(remain / 2);
    else na = Math.round((remain * a) / sum);
    let nb = remain - na;
    if (nb < 0) { nb = 0; na = remain; }
    const mix = { [changed]: v, [others[0]]: na, [others[1]]: nb } as unknown as DrinkMix;
    setMixUI(mix);
    presetEl.value = 'custom';
    setPresetBlurb();
    render();
  }

  // ── preset apply ────────────────────────────────────────────────────────────
  function onPresetChange() {
    const p = PRESETS.find((x) => x.id === presetEl.value);
    setPresetBlurb();
    if (!p) { render(); return; } // 'custom' — keep current values
    // Apply the preset's event defaults; keep guests, non-drinkers and mode.
    hoursEl.value = String(p.hours);
    setRadio('intensity', p.intensity);
    setMixUI(p.mix);
    sigToggle.checked = p.signatureCocktail;
    applyVisibility();
    render();
  }

  // ── mode change ─────────────────────────────────────────────────────────────
  function onModeChange() {
    if (getRadio('mode') === 'build' && !sigToggle.checked) {
      sigToggle.checked = true; // Build Your Bar centers on the signature drink
    }
    applyVisibility();
    render();
  }

  // ── status helper ───────────────────────────────────────────────────────────
  let statusTimer = 0;
  function status(msg: string) {
    statusEl.textContent = msg;
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => (statusEl.textContent = ''), 2500);
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to legacy path */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  // ── events ──────────────────────────────────────────────────────────────────
  // Reflect the clamped/sanitized value back once the user leaves the field.
  function resyncNumbers() {
    guestsEl.value = String(current.guests);
    hoursEl.value = String(current.hours);
    nonDrinkersEl.value = String(current.nonDrinkers);
  }
  for (const el of [guestsEl, hoursEl, nonDrinkersEl]) {
    el.addEventListener('input', render);
    el.addEventListener('change', resyncNumbers);
  }
  for (const el of form.querySelectorAll('input[name="mode"]')) {
    el.addEventListener('change', onModeChange);
  }
  for (const el of form.querySelectorAll('input[name="intensity"]')) {
    el.addEventListener('change', () => {
      presetEl.value = 'custom';
      setPresetBlurb();
      render();
    });
  }
  presetEl.addEventListener('change', onPresetChange);
  for (const id of MIX_IDS) {
    mixSlider(id).addEventListener('input', () => onMixInput(id));
  }
  sigToggle.addEventListener('change', () => {
    // Keep the chosen event so the cocktail suggestions stay event-specific.
    applyVisibility();
    render();
  });
  sigNameEl.addEventListener('input', render);

  // Quick-pick a suggested cocktail (event-delegated — the chips are re-rendered
  // on every update, so the listener lives on the stable container).
  sigSuggestionsEl.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest('[data-cocktail]') as HTMLElement | null;
    if (!chip) return;
    sigNameEl.value = chip.dataset.cocktail ?? '';
    render();
  });

  $('copy-btn').addEventListener('click', async () => {
    const ok = await copyText(toPlainText(lastResult));
    status(ok ? 'Shopping list copied!' : 'Press Ctrl/⌘+C to copy.');
  });
  $('print-btn').addEventListener('click', () => window.print());
  $('share-btn').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?${encode(current)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'How Much Booze', text: 'My party shopping list', url });
        return;
      } catch {
        /* user cancelled or it failed — fall back to clipboard */
      }
    }
    const ok = await copyText(url);
    status(ok ? 'Shareable link copied!' : url);
  });

  // ── init from URL, else from this page's default event ──────────────────────
  // A shared link (query string) always wins; otherwise seed from the page's
  // default preset (e.g. the wedding page opens on the Wedding event) so the
  // client matches the server-rendered first paint instead of resetting it.
  const search = window.location.search;
  const pageDefault = form.dataset.defaultPreset as Exclude<PresetId, 'custom'> | undefined;
  current =
    search && search !== '?' ? decode(search) : sanitizeInputs(inputsForPreset(pageDefault));
  writeForm(current);
  setPresetBlurb();
  applyVisibility();
  render();
}
