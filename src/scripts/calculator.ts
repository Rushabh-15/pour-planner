/**
 * Calculator controller — the only hydrating island on the page.
 *
 * Explicit Calculate flow (no live auto-calc):
 *   • Nothing is computed on page load or on input change.
 *   • A fresh visit (no URL params) shows a clean empty placeholder.
 *   • Calculate reads the CURRENT live form values and renders that exact result
 *     — the handler always re-reads the DOM, so it can never use a stale snapshot
 *     or fall back to defaults.
 *   • Editing any input after a result marks it stale ("Recalculate" cue);
 *     results never silently change and never reset to defaults.
 *   • Opening a shared link (URL params) restores those inputs AND their result —
 *     an explicit shared plan, never a silent fall-back to defaults.
 *
 * The URL, and copy / print / share, all derive from the displayed result. No
 * framework, no storage.
 */

import { calculate } from '../lib/calculator';
import { decode, encode, sanitizeInputs } from '../lib/url';
import {
  renderShoppingList,
  renderBreakdown,
  renderKeg,
  renderCocktailSuggestions,
  renderPrintSheet,
  printDate,
  summaryLine,
} from '../lib/render';
import { toPlainText } from '../lib/plaintext';
import { money, num } from '../lib/format';
import { PRESETS, inputsForPreset, mixForIntensity } from '../config/calculator.config';
import { cocktailsForPreset } from '../config/cocktails.config';
import type { CalcResult, CalculatorInputs, DrinkMix, Intensity, Mode, PresetId } from '../lib/types';

/**
 * Client-side crash fallback. If the island throws while initialising or while
 * calculating, reveal the friendly inline error panel (server-rendered, hidden
 * by default in Calculator.astro) instead of leaving a broken UI. Idempotent.
 *
 * A static site can't emit a real HTTP 500 for this, so /500 is just a styled
 * destination (see src/pages/500.astro).
 */
let calcFailed = false;
function failCalc(err: unknown) {
  if (calcFailed) return;
  calcFailed = true;
  console.error('[calculator] unrecoverable error — showing fallback', err);
  const box = document.getElementById('calc-error');
  if (!box) return;
  box.hidden = false;
  document.getElementById('calc-error-reload')?.addEventListener('click', () => location.reload());
  box.focus();
}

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
  const sigNameGroup = form.querySelector('[data-group="sig-name"]') as HTMLElement;
  const sigSuggestionsEl = $('sig-suggestions') as HTMLElement;
  const mixTotalEl = $('mix-total') as HTMLElement;

  const calcBtnLabel = $('calc-btn-label') as HTMLElement;
  const calcStatusEl = $('calc-status') as HTMLElement;
  const resultsEmptyEl = $('results-empty') as HTMLElement;
  const resultsEl = $('results') as HTMLElement;

  const shoppingEl = $('shopping-list') as HTMLElement;
  const breakdownEl = $('breakdown') as HTMLElement;
  const kegEl = $('keg') as HTMLElement;
  const printSheetEl = $('print-sheet') as HTMLElement;
  const statusEl = $('action-status') as HTMLElement;

  // Stamped once on load so the printout reads the day the user actually prints.
  const GENERATED_ON = printDate();

  const MIX_IDS = ['beer', 'wine', 'spirits'] as const;
  type MixId = (typeof MIX_IDS)[number];
  const mixSlider = (id: MixId) => $(`mix-${id}`) as HTMLInputElement;
  const mixOut = (id: MixId) => $(`out-${id}`) as HTMLElement;

  // ── explicit-calculate state ────────────────────────────────────────────
  let lastResult: CalcResult | null = null; // the result currently on screen
  let current: CalculatorInputs | null = null; // the inputs behind lastResult
  let hasResult = false; // a real result is displayed
  let stale = false; // inputs changed since that result was shown

  // ── radios ──────────────────────────────────────────────────────────────
  const getRadio = (name: string): string =>
    (form.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null)?.value ?? '';
  const setRadio = (name: string, value: string) => {
    const el = form.querySelector(
      `input[name="${name}"][value="${value}"]`,
    ) as HTMLInputElement | null;
    if (el) el.checked = true;
  };

  // ── read DOM → inputs (sanitized) ────────────────────────────────────────
  // Always reads the LIVE fields, so Calculate reflects exactly what's on screen.
  function readForm(): CalculatorInputs {
    return sanitizeInputs({
      // The Quick/Custom/Build mode tabs are gone — the live mix + intensity
      // always apply, which is exactly what `custom` means to the engine.
      mode: 'custom' as Mode,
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

  // ── write inputs → DOM (load / shared-link restore / preset apply) ────────
  function writeForm(s: CalculatorInputs) {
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
    blurbEl.textContent = p ? p.blurb : 'Custom mix — tune the ratio below.';
  }

  function applySigVisibility() {
    sigNameGroup.hidden = !sigToggle.checked;
  }

  /** Rebuild the event-specific cocktail quick-picks, highlighting the chosen one. */
  function refreshSuggestions() {
    sigSuggestionsEl.innerHTML = renderCocktailSuggestions(
      cocktailsForPreset(presetEl.value as PresetId),
      sigNameEl.value,
    );
  }

  // ── stale cue + the Calculate ↔ Recalculate label ────────────────────────
  function setCalcStatus(msg: string, kind: '' | 'stale' | 'error') {
    calcStatusEl.dataset.kind = kind;
    if (!msg) {
      calcStatusEl.hidden = true;
      calcStatusEl.textContent = '';
      return;
    }
    calcStatusEl.hidden = false; // present in the a11y tree first…
    calcStatusEl.textContent = msg; // …then change the text so it's announced
  }

  /** Mark the shown result out of date after the user edits an input. */
  function markStale() {
    if (!hasResult || stale) return;
    stale = true;
    calcBtnLabel.textContent = 'Recalculate';
    setCalcStatus('Inputs changed — recalculate to update your list.', 'stale');
  }

  function clearStale() {
    stale = false;
    calcBtnLabel.textContent = 'Calculate';
    setCalcStatus('', '');
  }

  // ── paint + reveal results ───────────────────────────────────────────────
  function paint(result: CalcResult) {
    $('out-total').textContent = num(result.breakdown.totalDrinks);
    $('out-cost').textContent = `${money(result.estCostLow)}–${money(result.estCostHigh)}`;
    $('out-formula').textContent = result.formula;
    $('out-summary').textContent = summaryLine(result);
    shoppingEl.innerHTML = renderShoppingList(result);
    breakdownEl.innerHTML = renderBreakdown(result);
    kegEl.innerHTML = renderKeg(result);
    printSheetEl.innerHTML = renderPrintSheet(result, GENERATED_ON);
  }

  function showEmpty() {
    resultsEl.hidden = true;
    resultsEmptyEl.hidden = false;
  }

  function revealResults(focus: boolean) {
    resultsEmptyEl.hidden = true;
    resultsEl.hidden = false;
    // Only pull focus on the FIRST reveal, so repeated recalcs don't yank a
    // keyboard user out of the form they're still editing. Focus + smooth-scroll
    // are nice-to-haves — guard them so a missing API never breaks Calculate.
    if (!focus) return;
    try {
      resultsEl.focus({ preventScroll: true });
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      resultsEl.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    } catch {
      /* no-op */
    }
  }

  // ── the one action: compute the current inputs and show them ─────────────
  function runCalculate() {
    try {
      const inputs = readForm();
      // Reflect any clamping back into the fields so what they see is what was
      // used (e.g. a typo'd 999999 guests shows the clamped value).
      guestsEl.value = String(inputs.guests);
      hoursEl.value = String(inputs.hours);
      nonDrinkersEl.value = String(inputs.nonDrinkers);

      if (inputs.guests <= 0 || inputs.hours <= 0) {
        // Don't reveal a zero result — nudge for the two essentials instead, and
        // send focus to the first field that needs fixing.
        setCalcStatus('Enter at least 1 guest and a duration to calculate.', 'error');
        (inputs.guests <= 0 ? guestsEl : hoursEl).focus();
        return;
      }

      const result = calculate(inputs);
      const firstReveal = !hasResult;
      current = inputs;
      lastResult = result;
      hasResult = true;
      paint(result);
      clearStale();
      revealResults(firstReveal);
      // The URL now mirrors exactly the result on screen (shareable plan).
      history.replaceState(null, '', `${location.pathname}?${encode(inputs)}`);
    } catch (err) {
      failCalc(err);
    }
  }

  // ── live UI side-effects (NEVER calculate) ───────────────────────────────
  // Numbers: mark stale on input; re-clamp the display on blur.
  function resyncNumbers() {
    const s = readForm();
    guestsEl.value = String(s.guests);
    hoursEl.value = String(s.hours);
    nonDrinkersEl.value = String(s.nonDrinkers);
  }
  for (const el of [guestsEl, hoursEl, nonDrinkersEl]) {
    el.addEventListener('input', markStale);
    el.addEventListener('change', resyncNumbers);
  }

  // Event preset: pre-fill hours up top + the (collapsed) mix / intensity /
  // signature, so a later Calculate uses the event's own defaults.
  presetEl.addEventListener('change', () => {
    const p = PRESETS.find((x) => x.id === presetEl.value);
    setPresetBlurb();
    if (p) {
      hoursEl.value = String(p.hours);
      setRadio('intensity', p.intensity);
      setMixUI(mixForIntensity(p.mix, p.intensity));
      sigToggle.checked = p.signatureCocktail;
      applySigVisibility();
    }
    refreshSuggestions();
    markStale();
  });

  // Intensity: reshape the event's mix from its Moderate baseline (keeps the
  // chosen event; on a custom mix there's no baseline so the sliders stay put).
  for (const el of form.querySelectorAll('input[name="intensity"]')) {
    el.addEventListener('change', () => {
      const p = PRESETS.find((x) => x.id === presetEl.value);
      if (p) setMixUI(mixForIntensity(p.mix, getRadio('intensity') as Intensity));
      markStale();
    });
  }

  // Mix sliders: always reconcile to 100, and flip the preset to Custom.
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
    if (nb < 0) {
      nb = 0;
      na = remain;
    }
    const mix = { [changed]: v, [others[0]]: na, [others[1]]: nb } as unknown as DrinkMix;
    setMixUI(mix);
    presetEl.value = 'custom';
    setPresetBlurb();
    markStale();
  }
  for (const id of MIX_IDS) {
    mixSlider(id).addEventListener('input', () => onMixInput(id));
  }

  // Signature cocktail.
  sigToggle.addEventListener('change', () => {
    applySigVisibility();
    refreshSuggestions();
    markStale();
  });
  sigNameEl.addEventListener('input', () => {
    refreshSuggestions();
    markStale();
  });
  // Quick-pick a suggested cocktail (event-delegated — chips are re-rendered).
  sigSuggestionsEl.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest('[data-cocktail]') as HTMLElement | null;
    if (!chip) return;
    sigNameEl.value = chip.dataset.cocktail ?? '';
    refreshSuggestions();
    markStale();
  });

  // Calculate — the button is type="submit", so this also handles Enter in a field.
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runCalculate();
  });

  // ── copy / print / share (operate on the displayed result) ───────────────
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

  $('copy-btn').addEventListener('click', async () => {
    if (!lastResult) return;
    const ok = await copyText(toPlainText(lastResult));
    status(ok ? 'Shopping list copied!' : 'Press Ctrl/⌘+C to copy.');
  });
  $('print-btn').addEventListener('click', () => {
    if (lastResult) window.print();
  });
  $('share-btn').addEventListener('click', async () => {
    if (!current) return;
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

  // ── init ─────────────────────────────────────────────────────────────────
  // A shared link (query string) restores its inputs AND shows their result.
  // A fresh visit seeds the form with the page's default event but shows the
  // empty state — nothing is calculated until the user asks. A throw here (e.g.
  // a malformed shared link) falls back to the friendly inline error panel.
  try {
    const search = window.location.search;
    const pageDefault = form.dataset.defaultPreset as Exclude<PresetId, 'custom'> | undefined;

    if (search && search !== '?') {
      const restored = decode(search);
      writeForm(restored);
      setPresetBlurb();
      applySigVisibility();
      refreshSuggestions();
      const result = calculate(restored);
      if (result.empty) {
        // A degenerate shared link (e.g. 0 guests) — show the empty state.
        showEmpty();
      } else {
        current = restored;
        lastResult = result;
        hasResult = true;
        paint(result);
        revealResults(false); // don't steal focus on load
        // Normalise the URL to the sanitized inputs.
        history.replaceState(null, '', `${location.pathname}?${encode(restored)}`);
      }
    } else {
      const seeded = sanitizeInputs(inputsForPreset(pageDefault));
      writeForm(seeded);
      setPresetBlurb();
      applySigVisibility();
      refreshSuggestions();
      showEmpty();
    }
  } catch (err) {
    failCalc(err);
  }
}
