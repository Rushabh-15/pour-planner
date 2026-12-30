/**
 * Calculator controller — the only hydrating island on the page.
 *
 * Explicit Calculate flow (no live auto-calc):
 *   • Nothing is computed on page load or on input change.
 *   • A fresh visit (no URL params) shows a clean empty placeholder.
 *   • Calculate reads the CURRENT live form values and renders that exact result
 *     — the handler always re-reads the DOM, so it can never use a stale snapshot
 *     or fall back to defaults.
 *   • Editing any input after a result marks it stale ("Recalculate" cue), until
 *     the inputs are back to what it was calculated from; results never silently
 *     change and never reset to defaults.
 *   • Opening a shared link (URL params) restores those inputs AND their result —
 *     an explicit shared plan, never a silent fall-back to defaults.
 *
 * The URL, and copy / print / share, all derive from the displayed result. No
 * framework, no storage.
 *
 * The states themselves (empty, shown, stale, rejected, crashed…) and the moves
 * between them live in src/lib/calc-state.ts. This file only feeds it events and
 * paints the outcome; see dispatch() and render(). Until it has started, the inline
 * script in Calculator.astro looks after the page.
 */

import { LOADING, missingEssential, planOf, transition, viewOf } from '../lib/calc-state';
import type { CalcEvent, CalcState, Plan } from '../lib/calc-state';
import { calculate } from '../lib/calculator';
import {
  clampNonDrinkers,
  encode,
  readLink,
  readNumber,
  readWhole,
  samePlan,
  sanitizeInputs,
} from '../lib/url';
import type { LinkNotes } from '../lib/url';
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
import { copyText, shareLink } from '../lib/share';
import type { ShareOutcome } from '../lib/share';
import { IDLE, REPEAT_PRESS, afterAttempt } from '../lib/action-status';
import type { ActionStatus, Attempt, Standing } from '../lib/action-status';
import { money, num } from '../lib/format';
import { PRESETS, inputsForPreset, mixForIntensity } from '../config/calculator.config';
import { cocktailsForPreset } from '../config/cocktails.config';
import type { CalculatorInputs, DrinkMix, Intensity, Mode, PresetId } from '../lib/types';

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

  const rootEl = $('calculator') as HTMLElement;
  const crashEl = $('calc-error') as HTMLElement;
  const crashAgainEl = $('calc-error-again') as HTMLElement;
  const calcBtnLabel = $('calc-btn-label') as HTMLElement;
  const calcStatusEl = $('calc-status') as HTMLElement;
  const resultsEmptyEl = $('results-empty') as HTMLElement;
  const resultsEl = $('results') as HTMLElement;

  const shoppingEl = $('shopping-list') as HTMLElement;
  const breakdownEl = $('breakdown') as HTMLElement;
  const kegEl = $('keg') as HTMLElement;
  const cappedEl = $('capped-note') as HTMLElement;
  const printSheetEl = $('print-sheet') as HTMLElement;
  const statusEl = $('action-status') as HTMLElement;

  const MIX_IDS = ['beer', 'wine', 'spirits'] as const;
  type MixId = (typeof MIX_IDS)[number];
  const mixSlider = (id: MixId) => $(`mix-${id}`) as HTMLInputElement;
  const mixOut = (id: MixId) => $(`out-${id}`) as HTMLElement;

  // ── lifecycle state (see src/lib/calc-state.ts) ───────────────────────────
  let state: CalcState = LOADING;
  let painted: Plan | null = null; // the plan currently in the results DOM

  /**
   * The drink mix, exactly. The sliders only move in 5% steps, so a value like 66
   * can't be read back from them: labels, calculation and URL all use this.
   * Only setMix() changes it.
   */
  let mix: DrinkMix = inputsForPreset().mix;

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
      guests: readWhole(guestsEl.value),
      hours: readNumber(hoursEl.value),
      preset: presetEl.value as PresetId,
      intensity: (getRadio('intensity') || 'moderate') as Intensity,
      mix,
      signatureCocktail: sigToggle.checked,
      signatureName: sigNameEl.value,
      nonDrinkers: readWhole(nonDrinkersEl.value) || 0, // blank = none
    });
  }

  // ── write inputs → DOM (load / shared-link restore / preset apply) ────────
  function writeForm(s: CalculatorInputs) {
    guestsEl.value = Number.isNaN(s.guests) ? '' : String(s.guests);
    hoursEl.value = String(s.hours);
    presetEl.value = s.preset;
    setRadio('intensity', s.intensity);
    nonDrinkersEl.value = String(s.nonDrinkers);
    sigToggle.checked = s.signatureCocktail;
    sigNameEl.value = s.signatureName;
    setMix(s.mix);
  }

  /** Show the clamped numbers. A blank or unreadable field is left as the user has it. */
  function showNumbers(s: CalculatorInputs) {
    if (guestsEl.value !== '') guestsEl.value = String(s.guests);
    if (hoursEl.value !== '') hoursEl.value = String(s.hours);
    if (nonDrinkersEl.value !== '') nonDrinkersEl.value = String(s.nonDrinkers);
  }

  /**
   * Non-drinkers as entered. Only Calculate caps them at the guest count: a typo in
   * Guests must not lower a number that may be out of sight inside Customize.
   */
  const enteredNonDrinkers = () =>
    clampNonDrinkers(readWhole(nonDrinkersEl.value) || 0, Infinity);

  function setMix(next: DrinkMix) {
    mix = next;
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

  // ── lifecycle → screen ───────────────────────────────────────────────────
  /** Move the lifecycle on and repaint. The only place `state` changes. */
  function dispatch(event: CalcEvent) {
    const next = transition(state, event);
    if (next === state) return;
    render(next);
    state = next;
    const undone = viewOf(state).result === 'current' && action.kind === 'message' && action.edited;
    if (undone) setAction(IDLE); // "Your latest changes aren't included": there are none now
  }

  /** Paint a lifecycle state. The only place that shows, hides or labels it. */
  function render(next: CalcState) {
    const view = viewOf(next);
    if (view.plan && view.plan !== painted) paint(view.plan);

    // Machine-readable copy of the lifecycle, for agents and tests.
    rootEl.dataset.state = next.status;
    rootEl.dataset.result = view.result;

    resultsEl.hidden = view.plan === null;
    resultsEmptyEl.hidden = view.plan !== null;
    calcBtnLabel.textContent = view.button;
    calcStatusEl.dataset.kind = view.cue?.kind ?? '';
    calcStatusEl.hidden = view.cue === null; // present in the a11y tree first…
    calcStatusEl.textContent = view.cue?.text ?? ''; // …then change the text so it's announced
    crashEl.hidden = !view.crashed;

    if (view.missing) rootEl.dataset.missing = view.missing;
    else delete rootEl.dataset.missing;
    for (const el of [guestsEl, hoursEl]) {
      const invalid = view.missing?.includes(el.id) ?? false;
      if (invalid) {
        el.setAttribute('aria-invalid', 'true');
        el.setAttribute('aria-describedby', calcStatusEl.id); // the message says what to enter
      } else {
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      }
    }
  }

  function paint(plan: Plan) {
    const { result } = plan;
    // Build everything before touching the page, so a throw can't half-paint it.
    const html = {
      shopping: renderShoppingList(result),
      breakdown: renderBreakdown(result),
      keg: renderKeg(result),
      print: renderPrintSheet(result, printDate()),
    };
    $('out-total').textContent = num(result.breakdown.totalDrinks);
    $('out-cost').textContent = `${money(result.estCostLow)}–${money(result.estCostHigh)}`;
    $('out-formula').textContent = result.formula;
    $('out-summary').textContent = summaryLine(result);
    shoppingEl.innerHTML = html.shopping;
    breakdownEl.innerHTML = html.breakdown;
    kegEl.innerHTML = html.keg;
    printSheetEl.innerHTML = html.print;
    painted = plan;
  }

  // Date the sheet when it is printed: the tab may have been open for days. This
  // event also covers printing from the browser's own menu.
  window.addEventListener('beforeprint', () => {
    if (painted) printSheetEl.innerHTML = renderPrintSheet(painted.result, printDate());
  });

  let linkNotes: LinkNotes | null = null; // what data-link-notes says
  /**
   * The URL always mirrors the plan on screen (shareable, no storage). `notes` are the
   * link's, while its plan is the one on screen. The clean address no longer shows
   * them, so they stay with the history entry, for Back and reload to find.
   */
  function syncUrl(inputs: CalculatorInputs, notes: LinkNotes | null, hash = '') {
    history.replaceState({ linkNotes: notes }, '', `${location.pathname}?${encode(inputs)}${hash}`);
    showLinkNotes(notes);
  }
  /** Tell agents and tests which link parameters weren't used as given. */
  function showLinkNotes(notes: LinkNotes | null) {
    linkNotes = notes && Object.values(notes).some((params) => params.length > 0) ? notes : null;
    if (linkNotes) rootEl.dataset.linkNotes = JSON.stringify(linkNotes);
    else delete rootEl.dataset.linkNotes;
  }

  // A same-page link (#faq) makes a new history entry for the plan on screen, and Back
  // can bring back one that held an earlier plan.
  window.addEventListener('popstate', () => {
    const plan = planOf(state);
    if (!plan) return;
    const sameAddress = location.search === `?${encode(plan.inputs)}`;
    const notes = sameAddress && history.state ? history.state.linkNotes : linkNotes;
    syncUrl(plan.inputs, notes, location.hash);
  });

  /**
   * Client-side crash fallback: show the friendly inline error panel (server-
   * rendered, hidden by default in Calculator.astro) instead of a broken UI. A
   * static site can't emit a real HTTP 500, so /500 is just a styled destination.
   */
  let crashes = 0; // since Calculate last worked
  function crash(err: unknown) {
    console.error('[calculator] unexpected error — showing fallback', err);
    crashes++;
    dispatch({ type: 'crashed' });
    // The panel may already be up. Change it, so every failed press is seen and announced.
    $('calc-error-attempt').textContent = String(crashes);
    crashAgainEl.hidden = crashes === 1;
    crashEl.focus();
    crashEl.scrollIntoView?.({ block: 'center' });
  }

  function focusResults() {
    // Focus + smooth-scroll are nice-to-haves — guard them so a missing API
    // never breaks Calculate.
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
      const missing = missingEssential(inputs);
      if (missing) {
        resyncNumbers();
        // Don't reveal a zero result — ask for what is missing instead, and send
        // focus to the first field that needs fixing.
        dispatch({ type: 'rejected', missing });
        (missing === 'hours' ? hoursEl : guestsEl).focus();
        return;
      }

      // Reflect any clamping back into the fields so what they see is what was
      // used (e.g. a typo'd 999999 guests shows the clamped value).
      const entered = enteredNonDrinkers();
      showNumbers(inputs);

      const firstReveal = planOf(state) === null;
      dispatch({ type: 'calculated', plan: { inputs, result: calculate(inputs) } });
      // Only pull focus on the FIRST reveal, so repeated recalcs don't yank a
      // keyboard user out of the form they're still editing.
      if (firstReveal) focusResults();
      cappedEl.hidden = entered === inputs.nonDrinkers;
      cappedEl.textContent = cappedEl.hidden
        ? ''
        : `Non-drinkers can’t outnumber guests, so we counted ${num(inputs.nonDrinkers)} instead of ${num(entered)}.`;
      setAction(IDLE); // it was about the previous plan
      syncUrl(inputs, null);
      crashes = 0;
    } catch (err) {
      crash(err);
    }
  }

  // ── live UI side-effects (NEVER calculate) ───────────────────────────────
  const markEdited = () => {
    const inputs = readForm();
    const missing = missingEssential(inputs);
    const plan = planOf(state);
    const matches = plan !== null && samePlan(inputs, plan.inputs);
    dispatch(missing ? { type: 'edited', valid: false, missing } : { type: 'edited', valid: true, matches });
  };

  // Numbers: mark stale on input; re-clamp the display on blur.
  function resyncNumbers() {
    showNumbers({ ...readForm(), nonDrinkers: enteredNonDrinkers() });
  }
  for (const el of [guestsEl, hoursEl, nonDrinkersEl]) {
    el.addEventListener('input', markEdited);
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
      setMix(mixForIntensity(p.mix, p.intensity));
      sigToggle.checked = p.signatureCocktail;
      applySigVisibility();
    }
    refreshSuggestions();
    markEdited();
  });

  // Intensity: reshape the event's mix from its Moderate baseline (keeps the
  // chosen event; on a custom mix there's no baseline so the sliders stay put).
  for (const el of form.querySelectorAll('input[name="intensity"]')) {
    el.addEventListener('change', () => {
      const p = PRESETS.find((x) => x.id === presetEl.value);
      if (p) setMix(mixForIntensity(p.mix, getRadio('intensity') as Intensity));
      markEdited();
    });
  }

  // Mix sliders: always reconcile to 100, and flip the preset to Custom.
  function onMixInput(changed: MixId) {
    const v = Math.min(100, Math.max(0, parseInt(mixSlider(changed).value, 10) || 0));
    const others = MIX_IDS.filter((i) => i !== changed) as MixId[];
    const a = mix[others[0]];
    const b = mix[others[1]];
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
    setMix({ ...mix, [changed]: v, [others[0]]: na, [others[1]]: nb });
    presetEl.value = 'custom';
    setPresetBlurb();
    markEdited();
  }
  for (const id of MIX_IDS) {
    mixSlider(id).addEventListener('input', () => onMixInput(id));
  }

  // Signature cocktail.
  sigToggle.addEventListener('change', () => {
    applySigVisibility();
    refreshSuggestions();
    markEdited();
  });
  sigNameEl.addEventListener('input', () => {
    refreshSuggestions();
    markEdited();
  });
  // Quick-pick a suggested cocktail (event-delegated — chips are re-rendered).
  sigSuggestionsEl.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest('[data-cocktail]') as HTMLElement | null;
    if (!chip) return;
    sigNameEl.value = chip.dataset.cocktail ?? '';
    refreshSuggestions();
    markEdited();
  });

  // ── copy / print / share (operate on the displayed result) ───────────────
  // What the space below the buttons says is one value: see src/lib/action-status.ts.
  const manualCopyEl = $('manual-copy') as HTMLElement;
  const manualCopyWhy = $('manual-copy-why') as HTMLElement;
  const manualCopyText = $('manual-copy-text') as HTMLTextAreaElement;
  const MANUAL_WHY = {
    blocked: 'Copying is blocked in this browser.',
    busy: 'The share sheet is already open. If you can’t see it, use the link.',
  };
  let action: ActionStatus = IDLE;

  /** Change and paint the status. The only place that does. */
  function setAction(next: ActionStatus) {
    if (next === action) return;
    action = next;
    rootEl.dataset.actionStatus = next.kind;
    statusEl.textContent = next.kind === 'message' ? next.text : '';
    manualCopyEl.hidden = next.kind !== 'manual';
    if (next.kind === 'manual') {
      manualCopyWhy.textContent = MANUAL_WHY[next.reason];
      manualCopyText.value = next.text;
      manualCopyText.focus();
      manualCopyText.select();
    }
    if (next.kind === 'message' && next.brief) {
      window.setTimeout(() => action === next && setAction(IDLE), 2500);
    }
  }

  function standingOf(plan: Plan): Standing {
    const shown = planOf(state);
    if (!shown || !samePlan(shown.inputs, plan.inputs)) return 'replaced';
    return viewOf(state).result === 'outdated' ? 'outdated' : 'current';
  }
  const finish = (attempt: Attempt, outcome: ShareOutcome | 'printed') =>
    setAction(afterAttempt(action, attempt, outcome, standingOf(attempt.plan)));

  manualCopyText.addEventListener('focus', () => manualCopyText.select());
  $('manual-copy-dismiss').addEventListener('click', () => {
    const button = action.kind === 'manual' ? action.button : 'copy';
    setAction(IDLE);
    $(`${button}-btn`).focus();
  });

  $('copy-btn').addEventListener('click', async () => {
    const plan = planOf(state);
    if (!plan) return;
    const text = toPlainText(plan.result);
    finish({ button: 'copy', plan, text }, (await copyText(text)) ? 'copied' : 'blocked');
  });
  $('print-btn').addEventListener('click', () => {
    const plan = planOf(state);
    if (!plan) return;
    window.print();
    finish({ button: 'print', plan, text: '' }, 'printed');
  });
  $('share-btn').addEventListener('click', async () => {
    const plan = planOf(state);
    if (!plan) return;
    // Ignore a double click, but no longer than that: the sheet may never report back.
    if (action.kind === 'sharing' && Date.now() - action.since < REPEAT_PRESS) return;
    const url = `${location.origin}${location.pathname}?${encode(plan.inputs)}`;
    setAction({ kind: 'sharing', since: Date.now() });
    finish({ button: 'share', plan, text: url }, await shareLink(url));
  });

  // ── anything the user did before this script loaded ──────────────────────
  // Recorded by the inline script in the form (Calculator.astro). Read it
  // before writeForm() runs, and replay it through the normal listeners after.
  type Field = HTMLInputElement | HTMLSelectElement;
  function readEarlyEdits(): () => void {
    const events = (form as HTMLFormElement & { early?: Field[] }).early ?? [];
    // One entry per field, in the order each was last touched.
    const fields = [...new Set([...events].reverse())].reverse();
    const edits = fields.map((el) => ({
      el,
      value: el.value,
      checked: el instanceof HTMLInputElement && el.checked,
    }));
    return () => {
      for (const { el, value, checked } of edits) {
        if (el.type === 'checkbox' || el.type === 'radio') (el as HTMLInputElement).checked = checked;
        else el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        // A number still being typed isn't finished: its own change event will follow.
        const typing = el.type === 'number' && el === document.activeElement;
        if (!typing) el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
  }

  // ── start ────────────────────────────────────────────────────────────────
  // A shared link restores its inputs AND shows their result. A fresh visit
  // seeds the form with the page's default event but shows the empty state —
  // nothing is calculated until the user asks.
  //
  // Deliberately not in a try: anything thrown from the top of this file down to
  // 'started' leaves the page `loading` with the inline handlers still in place,
  // and the inline script in Calculator.astro turns that into `failed`.
  const replayEarlyEdits = readEarlyEdits();
  const entry = readLink(window.location.search);
  const pageDefault = form.dataset.defaultPreset as Exclude<PresetId, 'custom'> | undefined;
  const inputs =
    entry.kind === 'fresh' ? sanitizeInputs(inputsForPreset(pageDefault)) : entry.inputs;

  const notes: LinkNotes = history.state?.linkNotes ?? entry.notes;
  showLinkNotes(notes);
  writeForm(inputs);
  setPresetBlurb();
  applySigVisibility();
  refreshSuggestions();
  rootEl.dataset.actionStatus = action.kind;
  dispatch({ type: 'started' });

  // Take over from the inline handlers. The button is type="submit", so this also
  // handles Enter in a field.
  form.oninput = null;
  form.onsubmit = null;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runCalculate();
  });

  // From here on the calculator works, so trouble with this plan is a crash.
  try {
    if (entry.kind === 'plan') {
      dispatch({ type: 'calculated', plan: { inputs, result: calculate(inputs) } });
      syncUrl(inputs, notes); // normalise the URL to the sanitized inputs
    }
    if (entry.kind === 'incomplete') dispatch({ type: 'rejected', missing: entry.missing });

    replayEarlyEdits();
    if (form.dataset.queued !== undefined) runCalculate();
  } catch (err) {
    crash(err);
  }
}
