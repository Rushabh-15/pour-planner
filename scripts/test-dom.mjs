/**
 * Integration test for the interactive island. Loads the built HTML into
 * happy-dom, executes the bundled client controller against it, and simulates
 * real user interactions to confirm the EXPLICIT-CALCULATE flow:
 *   • a fresh load pre-calculates nothing (empty state),
 *   • Calculate reads the current values and reveals that result,
 *   • editing an input marks the result stale without auto-updating,
 *   • Customize is collapsed by default, sliders reconcile, presets apply,
 *   • a shared link (URL params) restores its inputs AND shows their result.
 *
 *   npm run build && node scripts/test-dom.mjs
 */
import { build } from 'esbuild';
import vm from 'node:vm';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Window } from 'happy-dom';
import { SITE_URL } from '../src/config/site.config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readPage = (page) => readFileSync(join(root, 'dist', page), 'utf-8');
const bodyOf = (page) => readPage(page).match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
const html = readPage('index.html');

// Bundle the client controller as an IIFE we can run inside a happy-dom context.
const bundled = (
  await build({
    entryPoints: [join(root, 'src/scripts/calculator.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    logLevel: 'silent',
  })
).outputFiles[0].text;

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fresh happy-dom window with the island booted against the built body. */
function mount(url, page = 'index.html') {
  const window = new Window({ url });
  window.document.body.innerHTML = bodyOf(page);
  vm.createContext(window);
  vm.runInContext(bundled, window);
  return window;
}

/** Shorthands for driving a mounted page. */
function tools(window) {
  const $ = (id) => window.document.getElementById(id);
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  return {
    $,
    fire,
    /** Type a value; commit() also leaves the field, as a real user would. */
    set: (id, v) => { $(id).value = v; fire($(id), 'input'); },
    commit: (id, v) => { $(id).value = v; fire($(id), 'input'); fire($(id), 'change'); },
    calc: () => fire($('calc-form'), 'submit'),
    root: $('calculator').dataset,
    query: () => window.location.search,
  };
}

// ════════════════════════ A. Fresh visit (no URL params) ════════════════════════
{
  const window = mount(`${SITE_URL}/`);
  const document = window.document;
  const $ = (id) => document.getElementById(id);
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

  console.log('Fresh visit:');

  // 1. Nothing is pre-calculated — empty state shown, results hidden.
  ok($('results').hidden === true, 'fresh load hides the results card (nothing pre-calculated)');
  ok($('results-empty').hidden === false, 'fresh load shows the empty placeholder');
  ok($('out-total').textContent.trim() === '', 'fresh load renders no total');

  // 2. Customize (all the secondary controls) is collapsed by default.
  ok($('customize').open === false, 'Customize is collapsed by default');

  // 3. Editing before any Calculate neither computes nor shows a stale cue.
  $('guests').value = '120';
  fire($('guests'), 'input');
  ok($('results').hidden === true, 'editing before Calculate does not reveal results');
  ok($('calc-status').hidden === true, 'no stale cue before the first Calculate');

  // 4. Calculate reads the CURRENT values and reveals that exact result.
  $('guests').value = '50';
  $('hours').value = '4';
  fire($('calc-form'), 'submit');
  ok($('results').hidden === false, 'Calculate reveals the results card');
  ok($('results-empty').hidden === true, 'Calculate hides the empty placeholder');
  const total50 = Number($('out-total').textContent.replace(/,/g, ''));
  ok(total50 > 0, `result reflects the entered values (50 guests, 4h → ${total50} drinks)`);
  ok($('shopping-list').querySelectorAll('li').length >= 6, 'shopping list rendered with items');

  // 5. Changing an input marks the result stale WITHOUT auto-updating it.
  $('guests').value = '200';
  fire($('guests'), 'input');
  ok($('calc-status').hidden === false, 'changing an input shows the recalculate cue');
  ok($('calc-status').dataset.kind === 'stale', 'cue is styled as the stale (amber) kind');
  ok($('calc-btn-label').textContent.trim() === 'Recalculate', 'button label switches to Recalculate');
  ok(Number($('out-total').textContent.replace(/,/g, '')) === total50, 'results do NOT auto-update on input change');

  // 6. Recalculate uses the new values and clears the cue.
  fire($('calc-form'), 'submit');
  const total200 = Number($('out-total').textContent.replace(/,/g, ''));
  ok(total200 > total50, `Recalculate uses the new values (${total50} → ${total200})`);
  ok($('calc-status').hidden === true, 'cue clears after recalculating');
  ok($('calc-btn-label').textContent.trim() === 'Calculate', 'button label returns to Calculate');

  // 7. URL mirrors exactly the displayed result for sharing.
  ok(/[?&]g=200\b/.test(window.location.search), `URL reflects the shown result (${window.location.search})`);

  // 8. Mix sliders still reconcile to 100% (inside Customize).
  $('mix-beer').value = '80';
  fire($('mix-beer'), 'input');
  const b = Number($('mix-beer').value), w = Number($('mix-wine').value), s = Number($('mix-spirits').value);
  ok(b + w + s === 100, `sliders reconcile to 100 (got ${b}+${w}+${s})`);
  ok($('out-beer').textContent.trim() === '80%', 'beer output label updated to 80%');
  ok($('preset').value === 'custom', 'manual mix flips preset to Custom');

  // 9. Applying a preset updates duration + mix but does NOT calculate.
  $('preset').value = 'gameday';
  fire($('preset'), 'change');
  ok($('hours').value === '4', 'preset set duration to 4h');
  ok(Number($('mix-beer').value) === 66, `Game day (Heavy) sets a beer-led, spirits-leaning mix (beer got ${$('mix-beer').value})`);
  ok($('calc-status').hidden === false, 'applying a preset marks the result stale');

  // 10. Signature suggestions render and are click-to-fill (live, not gated by Calculate).
  $('sig-toggle').checked = true;
  fire($('sig-toggle'), 'change');
  ok(document.querySelector('[data-group="sig-name"]').hidden === false, 'enabling the signature reveals the name field');
  const chips = document.querySelectorAll('#sig-suggestions [data-cocktail]');
  ok(chips.length === 5, `5 cocktail suggestions render for the event (got ${chips.length})`);
  const want = chips[0].getAttribute('data-cocktail');
  chips[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  ok($('sig-name').value === want, `clicking a suggestion fills the name (got "${$('sig-name').value}")`);

  // 11. Calculate with zero guests is rejected with a hint, not a zero-result card.
  $('guests').value = '0';
  fire($('calc-form'), 'submit');
  ok($('calc-status').dataset.kind === 'error', 'zero guests → validation hint (no zero result)');
  ok(Number($('out-total').textContent.replace(/,/g, '')) === total200, 'rejected Calculate leaves the prior result untouched');

  // 12. Copy writes the shopping-list text to the clipboard (after a real calc).
  $('guests').value = '50';
  fire($('calc-form'), 'submit');
  let copied = '';
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (t) => { copied = t; } },
  });
  $('copy-btn').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(20);
  ok(/SHOPPING LIST/.test(copied), 'Copy writes the list to the clipboard');

  await window.happyDOM?.close?.();
}

// ═══════════════ B. Shared link (URL params) restores inputs AND shows result ═══════════════
{
  const window = mount(`${SITE_URL}/?g=80&h=4&e=birthday&m=c&i=m&b=50&w=30&s=20&n=0&c=0`);
  const document = window.document;
  const $ = (id) => document.getElementById(id);

  console.log('Shared link:');
  ok($('results').hidden === false, 'shared link shows results on load (no empty state)');
  ok($('results-empty').hidden === true, 'shared link hides the empty placeholder');
  ok($('guests').value === '80', 'shared link restores the guest count (no fall-back to defaults)');
  ok($('out-total').textContent.replace(/,/g, '') === '440',
     `shared link shows the shared result (got ${$('out-total').textContent})`);
  ok($('calc-status').hidden === true, 'a restored plan is not marked stale');

  await window.happyDOM?.close?.();
}

// ═══════════════ C. Multi-page: the wedding landing page builds with its own seed + JSON-LD ═══════════════
{
  console.log('Wedding page:');
  const weddingHtml = readFileSync(join(root, 'dist', 'wedding-alcohol-calculator', 'index.html'), 'utf-8');
  ok(/data-default-preset="wedding"/.test(weddingHtml), 'wedding page seeds the calculator with the Wedding event');
  ok(/Wedding Alcohol Calculator/.test(weddingHtml) && /"@type":"FAQPage"/.test(weddingHtml),
     'wedding page keeps its H1 + FAQPage JSON-LD');
}

// ═══════════════ D. Calculate lifecycle: every state the user can reach ═══════════════
{
  const window = mount(`${SITE_URL}/`);
  const document = window.document;
  const $ = (id) => document.getElementById(id);
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const set = (id, v) => { $(id).value = v; fire($(id), 'input'); };

  console.log('Lifecycle:');
  set('guests', '0');
  fire($('calc-form'), 'submit');
  ok($('calc-status').dataset.kind === 'error' && $('results').hidden && !$('results-empty').hidden,
     'rejected with no earlier result: error shown, empty placeholder stays');
  ok($('calc-btn-label').textContent === 'Calculate', 'rejected with no earlier result: button still says Calculate');
  ok(document.activeElement === $('guests'), 'rejected: focus moves to the field to fix');

  set('guests', '50');
  fire($('calc-form'), 'submit');
  ok(document.activeElement === $('results'), 'first result takes focus');
  const total = $('out-total').textContent;
  const url = window.location.search;

  $('guests').focus();
  set('guests', '60');
  fire($('calc-form'), 'submit');
  ok(document.activeElement === $('guests'), 'later results leave focus in the form');

  set('guests', '50');
  fire($('calc-form'), 'submit');
  set('guests', '0');
  fire($('calc-form'), 'submit');
  ok(!$('results').hidden && $('out-total').textContent === total, 'rejected with an earlier result: that result stays');
  ok($('calc-btn-label').textContent === 'Recalculate', 'rejected with an earlier result: button says Recalculate');
  ok(window.location.search === url, 'rejected: URL still describes the result on screen');
  ok($('calc-error').hidden, 'the crash panel stays hidden throughout');
  const root = $('calculator').dataset;
  ok(root.state === 'rejected' && root.result === 'outdated', 'data-state / data-result expose the lifecycle');
  ok(/id="calculator"[^>]*data-state="loading"/.test(html), 'server HTML says "loading" until the script takes over');

  await window.happyDOM?.close?.();
}

// ═══════════════ E. Unreadable numbers are rejected, never calculated as NaN ═══════════════
{
  console.log('Unreadable numbers:');
  const window = mount(`${SITE_URL}/`);
  const { $, set, calc, root, query } = tools(window);

  set('guests', '');
  calc();
  ok(root.state === 'rejected' && $('results').hidden, 'blank guests → rejected, no result card');
  ok($('calc-status').dataset.kind === 'error', 'blank guests → error shown');
  ok(!/NaN/.test(query()), 'blank guests → no NaN in the URL');

  set('guests', '50');
  calc();
  const total = $('out-total').textContent;
  const url = query();
  for (const field of ['guests', 'hours']) {
    const before = $(field).value;
    set(field, '');
    calc();
    ok(root.state === 'rejected' && root.result === 'outdated', `blank ${field} with an earlier result → rejected, result marked outdated`);
    ok($('out-total').textContent === total && query() === url, `blank ${field} → earlier result and URL untouched`);
    ok(/out of date/.test($('calc-status').textContent), `blank ${field} → the message says the list is out of date`);
    set(field, before);
    calc();
  }

  set('nonDrinkers', '');
  calc();
  ok(root.state === 'shown' && !/NaN/.test(query()), 'blank non-drinkers counts as none, no NaN in the URL');
  await window.happyDOM?.close?.();
}

// ═══════════════ F. Clearing Guests keeps the non-drinkers count ═══════════════
{
  console.log('Clearing Guests:');
  const window = mount(`${SITE_URL}/`);
  const { $, set, commit, calc, query } = tools(window);
  commit('nonDrinkers', '10');
  commit('guests', '');
  ok($('nonDrinkers').value === '10', 'leaving a blank Guests field keeps the non-drinkers count');
  calc();
  ok($('nonDrinkers').value === '10', 'a rejected Calculate keeps it too');
  commit('guests', '50');
  calc();
  ok(/[?&]n=10\b/.test(query()), 'and it is used once Guests is filled in');
  const capped = () => !$('capped-note').hidden && $('capped-note').textContent;
  commit('guests', '5');
  ok($('nonDrinkers').value === '10' && !capped(), 'fewer guests than non-drinkers: nothing changes while typing');
  commit('guests', '50');
  calc();
  ok(/[?&]n=10\b/.test(query()) && !capped(), 'so correcting a mistyped guest count keeps all 10');
  commit('guests', '5');
  set('hours', '');
  calc();
  ok($('nonDrinkers').value === '10' && !capped(), 'a rejected Calculate does not cap them either');
  set('hours', '4');
  calc();
  ok($('nonDrinkers').value === '5' && /[?&]g=5&.*[?&]n=5\b/.test(query()), 'Calculate caps them at the guest count, and the field shows it');
  ok(/counted 5\b.*\b10\b/.test(capped()) && $('capped-note').getAttribute('role') === 'status' && $('results').contains($('capped-note')), `and says so with the results: "${capped()}"`);
  set('guests', '60');
  ok(capped(), 'the message stays while that list is on screen');
  calc();
  ok(!capped() && /[?&]n=5\b/.test(query()), 'and goes with the next one');
  await window.happyDOM?.close?.();
}

// ═══════════════ G. The input error clears as soon as the input is valid ═══════════════
{
  console.log('Clearing the error:');
  const window = mount(`${SITE_URL}/`);
  const { $, set, calc, root } = tools(window);
  set('guests', '0');
  set('hours', '');
  calc();
  set('guests', '50');
  ok(root.state === 'rejected', 'still missing hours → error stays');
  set('hours', '4');
  ok(root.state === 'empty' && $('calc-status').hidden, 'valid again, no earlier result → error clears');
  calc();
  set('guests', '0');
  calc();
  set('guests', '60');
  ok(root.state === 'stale' && $('calc-status').dataset.kind === 'stale', 'valid again, earlier result → back to the recalculate cue');
  ok($('calc-btn-label').textContent === 'Recalculate', 'and the button still says Recalculate');
  await window.happyDOM?.close?.();
}

// ═══════════════ H. The crash panel clears on the next successful calculation ═══════════════
{
  console.log('Crash panel:');
  const window = mount(`${SITE_URL}/`);
  const { $, set, calc, root } = tools(window);
  const realError = window.console.error;
  window.console.error = () => {};
  const realReplace = window.history.replaceState;
  window.history.replaceState = () => { throw new Error('boom'); };
  calc();
  ok(root.state === 'crashed' && !$('calc-error').hidden, 'a throw shows the crash panel');
  ok($('calc-error-again').hidden && $('calc-error').getAttribute('role') === 'alert' && $('calc-error').contains($('calc-error-again')), 'in a region that is announced when it changes');
  calc();
  ok(root.state === 'crashed' && !$('calc-error-again').hidden && /attempt 2/.test($('calc-error-again').textContent), 'crashing again changes it');
  window.history.replaceState = realReplace;
  window.console.error = realError;

  set('guests', '0');
  calc();
  ok(!$('calc-error').hidden && $('calc-status').dataset.kind === 'error', 'rejected input after a crash: panel stays, input error shows');
  set('guests', '60');
  ok(!$('calc-error').hidden && $('calc-status').dataset.kind !== 'error', 'editing alone does not dismiss the panel');
  calc();
  ok(root.state === 'shown' && $('calc-error').hidden, 'the next successful calculation clears it');
  window.console.error = () => {};
  window.history.replaceState = () => { throw new Error('boom'); };
  calc();
  ok(root.state === 'crashed' && $('calc-error-again').hidden, 'and a later crash starts counting afresh');
  window.history.replaceState = realReplace;
  window.console.error = realError;
  await window.happyDOM?.close?.();
}

// ═══════════════ I. Page entry: what the query string opens ═══════════════
{
  console.log('Page entry:');
  const window = mount(`${SITE_URL}/?m=c&g=0&h=4&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0`);
  const { $, root } = tools(window);
  ok(root.state === 'rejected' && $('results').hidden && $('preset').value === 'bbq', 'a 0-guest link fills the form, shows no result and asks for guests');
  await window.happyDOM?.close?.();
}
for (const q of ['utm_source=newsletter&utm_medium=email', 'fbclid=abc', 'gclid=abc']) {
  const window = mount(`${SITE_URL}/?${q}`);
  const { root, query } = tools(window);
  ok(root.state === 'empty', `?${q} opens the normal empty form`);
  ok(query() === `?${q}`, `?${q} is left in the address bar`);
  await window.happyDOM?.close?.();
}
{
  const window = mount(`${SITE_URL}/wedding-alcohol-calculator/?utm_source=x`, 'wedding-alcohol-calculator/index.html');
  const { $, root } = tools(window);
  ok(root.state === 'empty' && $('preset').value === 'wedding' && $('hours').value === '5',
     'a tracking link to the wedding page keeps the Wedding preset');
  await window.happyDOM?.close?.();
}

// ═══════════════ I2. What is missing: the message, the fields and data-missing agree ═══════════════
{
  console.log('Missing input:');
  /** Message, data-missing and the marked fields, checked against each other. */
  const report = (t) => {
    const marked = ['guests', 'hours'].filter((id) => t.$(id).getAttribute('aria-invalid') === 'true');
    const described = ['guests', 'hours'].filter((id) => t.$(id).getAttribute('aria-describedby') === 'calc-status');
    assert.deepEqual(described, marked);
    assert.equal(marked.join(' '), t.root.missing ?? '');
    return `${t.root.state}|${t.root.missing ?? ''}|${t.$('calc-status').hidden ? '' : t.$('calc-status').textContent}`;
  };
  const GUESTS = 'Enter at least 1 guest to calculate.';
  const HOURS = 'Enter a duration of more than 0 hours to calculate.';
  const BOTH = 'Enter at least 1 guest and a duration to calculate.';

  const window = mount(`${SITE_URL}/`);
  const t = tools(window);
  ok(report(t) === 'empty||', 'a fresh visit marks nothing');
  t.set('hours', '');
  t.calc();
  ok(report(t) === `rejected|hours|${HOURS}` && window.document.activeElement === t.$('hours'), 'only hours blank → only hours is asked for');
  t.set('hours', '4');
  ok(report(t) === 'empty||', 'filled in → cleared everywhere');
  t.set('guests', '0');
  t.set('hours', '0');
  t.calc();
  ok(report(t) === `rejected|guests hours|${BOTH}` && window.document.activeElement === t.$('guests'), 'both missing → both, starting at the first');
  t.set('guests', '50');
  ok(report(t) === `rejected|hours|${HOURS}`, 'one filled in → the message moves on to the other');
  t.set('hours', '4');
  t.calc();
  ok(report(t) === 'shown||', 'a result marks nothing');
  t.set('guests', '');
  ok(report(t).startsWith('stale||'), 'blanking a field is not an error until Calculate');
  await window.happyDOM?.close?.();

  for (const [q, missing, text] of [['g=abc&h=4', 'guests', GUESTS], ['g=0&h=4', 'guests', GUESTS], ['g=-5&h=4', 'guests', GUESTS], ['g=80&h=0', 'hours', HOURS]]) {
    const window = mount(`${SITE_URL}/?m=c&e=bbq&i=m&b=70&w=15&s=15&n=7&c=0&${q}`);
    const t = tools(window);
    const needed = JSON.parse(t.root.linkNotes).needed.join();
    ok(report(t) === `rejected|${missing}|${text}` && needed === missing[0] && t.$('results').hidden && t.$('nonDrinkers').value === '7', `link with ${q} → asks for ${missing}, keeps the rest`);
    await window.happyDOM?.close?.();
  }
  const plain = mount(`${SITE_URL}/?utm_source=x`);
  ok(report(tools(plain)) === 'empty||', 'a link with no plan opens the normal form with no error');
  await plain.happyDOM?.close?.();
}

// ═══════════════ J. A link with an unreadable guest count asks for it ═══════════════
{
  console.log('Unreadable guests in a link:');
  const window = mount(`${SITE_URL}/?m=c&g=NaN&h=6&e=bbq&i=m&b=70&w=15&s=15&n=7&c=0`);
  const { $, commit, calc, root, query } = tools(window);
  ok(root.state === 'rejected' && $('results').hidden, 'g=NaN → no result, asks for guests');
  ok($('calc-status').dataset.kind === 'error' && !$('calc-status').hidden, 'g=NaN → the message is visible');
  ok($('guests').value === '', 'g=NaN → Guests is blank, not 40');
  ok($('hours').value === '6' && $('preset').value === 'bbq' && $('nonDrinkers').value === '7', 'the rest of the plan is filled in');
  commit('guests', '50');
  ok(root.state === 'empty', 'entering guests clears the message');
  calc();
  ok(root.state === 'shown' && /[?&]g=50&h=6&e=bbq\b/.test(query()), 'and the plan can be calculated');
  await window.happyDOM?.close?.();
}

{
  console.log('Link notes:');
  const window = mount(`${SITE_URL}/?m=c&g=20&h=4&e=bbq&i=zzz&b=70&w=15&s=15&n=500&c=0&utm_source=x`);
  const { root } = tools(window);
  const notes = JSON.parse(root.linkNotes);
  ok(notes.ignored[0] === 'utm_source' && notes.defaulted[0] === 'i' && notes.clamped[0] === 'n',
     'data-link-notes lists what was ignored, defaulted and clamped');
  await window.happyDOM?.close?.();

  // They describe the link, so they last as long as its plan does.
  const LINK = '?m=c&g=80&h=abc&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0&utm_source=x';
  const opened = mount(`${SITE_URL}/${LINK}`);
  const t = tools(opened);
  const kept = t.root.linkNotes;
  ok(/"defaulted":\["h"\]/.test(kept) && t.query() === '?m=c&g=80&h=4&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0', 'the address is cleaned up straight away, the notes stay');
  opened.console.error = () => {};
  t.set('guests', '');
  t.calc();
  ok(t.root.state === 'rejected' && t.root.linkNotes === kept, 'a rejected Calculate keeps them');
  t.set('guests', '90');
  const real = opened.history.replaceState;
  opened.history.replaceState = () => { throw new Error('boom'); };
  t.calc();
  opened.history.replaceState = real;
  ok(t.root.state === 'crashed' && t.root.linkNotes === kept, 'so does a crash');
  t.calc();
  ok(t.root.state === 'shown' && !('linkNotes' in t.root) && /[?&]g=90&h=4&/.test(t.query()) && !/utm/.test(t.query()), 'a new plan clears them, and takes over the address');
  await opened.happyDOM?.close?.();

  const needs = mount(`${SITE_URL}/?m=c&g=abc&h=4&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0`);
  const n = tools(needs);
  const asked = 'linkNotes' in n.root && !n.$('calc-status').hidden;
  n.set('guests', '50');
  n.calc();
  ok(asked && !('linkNotes' in n.root) && n.$('calc-status').hidden && !n.$('guests').hasAttribute('aria-invalid'), 'the message that asks for a missing value goes with them');
  await needs.happyDOM?.close?.();

  const plain = mount(`${SITE_URL}/`);
  ok(!('linkNotes' in tools(plain).root), 'no attribute when there is nothing to report');
  await plain.happyDOM?.close?.();
}

// ═══════════════ K. The server HTML never lets the browser submit the form itself ═══════════════
{
  console.log('Before the script loads:');
  for (const page of ['index.html', 'wedding-alcohol-calculator/index.html']) {
    const hint = (body) => body.match(/id="preset-blurb"[^>]*>([^<]*)</)[1];
    const started = mount(`${SITE_URL}/`, page);
    ok(hint(readPage(page)) !== '' && hint(readPage(page)) === started.document.getElementById('preset-blurb').innerHTML, `${page}: the event hint is the one the script sets ("${hint(readPage(page))}")`);
    await started.happyDOM?.close?.();
    const opening = readPage(page).match(/<form[^>]*id="calc-form"[^>]*>[\s\S]*?<\/script>/)[0];
    ok(/onsubmit =[\s\S]*return false/.test(opening) && /oninput =/.test(opening) && !/<input|<button/.test(opening), `${page}: early edits and Calculate are recorded, not submitted`);
  }
}

// ═══════════════ L. Share: every way an attempt can end ═══════════════
/** Mount with a result on screen and controllable share / clipboard APIs. */
function mountForSharing({ share, clipboardWorks = true }) {
  const window = mount(`${SITE_URL}/?m=c&g=80&h=4&e=birthday&i=m&b=45&w=30&s=25&n=0&c=0`);
  const log = { copied: [], shares: 0 };
  const define = (name, value) => Object.defineProperty(window.navigator, name, { configurable: true, value });
  define('clipboard', { writeText: async (t) => { if (!clipboardWorks) throw new Error('blocked'); log.copied.push(t); } });
  define('share', share && (() => { log.shares++; return share(window); }));
  const t = tools(window);
  return { window, log, ...t, click: async (id) => { t.fire(t.$(id), 'click'); await wait(5); } };
}
{
  console.log('Share:');
  const sheet = mountForSharing({ share: async () => {} });
  await sheet.click('share-btn');
  ok(sheet.log.shares === 1 && sheet.log.copied.length === 0 && sheet.$('action-status').textContent === '',
     'share sheet used → clipboard untouched, no message');
  await sheet.window.happyDOM?.close?.();

  const noSheet = mountForSharing({});
  await noSheet.click('share-btn');
  ok(/\?m=c&g=80&/.test(noSheet.log.copied[0]) && /link copied/.test(noSheet.$('action-status').textContent),
     'no share sheet → link copied');
  await noSheet.window.happyDOM?.close?.();

  const broken = mountForSharing({ share: async (w) => { throw new w.DOMException('no', 'NotAllowedError'); } });
  await broken.click('share-btn');
  ok(broken.log.copied.length === 1, 'share sheet unavailable → falls back to copying');
  await broken.window.happyDOM?.close?.();
}

{
  const cancelled = mountForSharing({ share: async (w) => { throw new w.DOMException('cancelled', 'AbortError'); } });
  await cancelled.click('share-btn');
  ok(cancelled.log.copied.length === 0, 'cancelling the share sheet leaves the clipboard alone');
  ok(cancelled.$('action-status').textContent === '', 'and shows no success message');
  await cancelled.window.happyDOM?.close?.();
}

{
  let close;
  const busy = mountForSharing({ share: () => new Promise((r) => { close = r; }) });
  await busy.click('share-btn');
  await busy.click('share-btn');
  ok(busy.log.shares === 1 && busy.log.copied.length === 0, 'clicking Share again while the sheet is open does nothing');
  close();
  await wait(5);
  await busy.click('share-btn');
  ok(busy.log.shares === 2, 'and Share works again once it closes');
  await busy.window.happyDOM?.close?.();
}

{
  const blocked = mountForSharing({ clipboardWorks: false });
  const { $, click, calc, set, window } = blocked;
  const selected = () => {
    const el = $('manual-copy-text');
    return window.document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length;
  };
  await click('share-btn');
  ok(!$('manual-copy').hidden && /\?m=c&g=80&/.test($('manual-copy-text').value) && selected(),
     'copying blocked → the link is shown, already selected');
  await wait(2700);
  ok(!$('manual-copy').hidden, 'and it stays past the usual message timeout');
  await click('manual-copy-dismiss');
  ok($('manual-copy').hidden && window.document.activeElement === $('share-btn'), 'Dismiss hides it and returns focus to Share');

  await click('copy-btn');
  ok(/SHOPPING LIST/.test($('manual-copy-text').value) && selected(), 'Copy list blocked → the list is shown, already selected');
  set('guests', '0');
  calc();
  ok(!$('manual-copy').hidden, 'a rejected Calculate keeps it');
  set('guests', '90');
  calc();
  ok($('manual-copy').hidden, 'calculating again hides it');
  await window.happyDOM?.close?.();
}

// ═══════════════ L2. Copy / share: one status, always about the plan it was for ═══════════════
{
  console.log('Copy and share status:');
  /** What is showing: the message, the panel, or nothing. Never both. */
  const showing = ({ $, root }) => {
    const message = $('action-status').textContent;
    const panel = $('manual-copy').hidden ? '' : $('manual-copy').querySelector('label').textContent.replace(/\s+/g, ' ').trim();
    assert.ok(!(message && panel), `both showing: ${message} / ${panel}`);
    assert.equal(root.actionStatus, panel ? 'manual' : message ? 'message' : root.actionStatus === 'sharing' ? 'sharing' : 'idle');
    return message || panel;
  };
  const TAIL = 'Your latest changes aren’t included.';

  // Edited since: every way of sending the plan says so, and still sends the plan on screen.
  const sheet = mountForSharing({ share: async () => {} });
  sheet.set('guests', '200');
  await sheet.click('share-btn');
  ok(showing(sheet) === `Shared the plan for 80 guests. ${TAIL}`, `shared: "${showing(sheet)}"`);
  await sheet.click('copy-btn');
  ok(showing(sheet) === `Copied the list for 80 guests. ${TAIL}` && /80 guests/.test(sheet.log.copied[0]), `copied: "${showing(sheet)}"`);
  sheet.set('guests', '');
  sheet.calc();
  await sheet.click('share-btn');
  ok(sheet.root.state === 'rejected' && showing(sheet) === `Shared the plan for 80 guests. ${TAIL}`, 'the same after a rejected Calculate');
  const sheetWait = wait(2700).then(() => ok(showing(sheet).endsWith(TAIL), 'it stays, unlike a plain "copied"'));
  const noSheet = mountForSharing({});
  noSheet.set('guests', '200');
  await noSheet.click('share-btn');
  ok(showing(noSheet) === `Copied the link to the plan for 80 guests. ${TAIL}` && /[?&]g=80&/.test(noSheet.log.copied[0]), `link copied: "${showing(noSheet)}"`);
  noSheet.calc();
  ok(showing(noSheet) === '', 'recalculating clears it');
  await noSheet.click('share-btn');
  ok(showing(noSheet) === 'Shareable link copied!' && /[?&]g=200&/.test(noSheet.log.copied[1]), 'and then there is nothing to warn about');
  await wait(2700);
  ok(showing(noSheet) === '', 'a plain "copied" goes away by itself');
  await sheetWait;
  await sheet.window.happyDOM?.close?.();
  await noSheet.window.happyDOM?.close?.();

  // Blocked, then not.
  let allowed = false;
  const flaky = mountForSharing({});
  Object.defineProperty(flaky.window.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { if (!allowed) throw new Error('blocked'); } } });
  await flaky.click('share-btn');
  ok(/Copying is blocked/.test(showing(flaky)), 'copying blocked → the panel');
  allowed = true;
  await flaky.click('copy-btn');
  ok(showing(flaky) === 'Shopping list copied!', 'a copy that then works replaces the panel');
  await flaky.window.happyDOM?.close?.();

  // Recalculated while a copy was still waiting (a permission prompt, say).
  for (const [ends, expected] of [['fail', 'That was the earlier plan. Press Copy list again.'], ['done', `Copied the list for 80 guests. ${TAIL}`]]) {
    const slow = mountForSharing({});
    let finish;
    Object.defineProperty(slow.window.navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise((done, fail) => { finish = { done, fail }; }) } });
    await slow.click('copy-btn');
    slow.set('guests', '200');
    slow.calc();
    finish[ends]();
    await wait(5);
    ok(showing(slow) === expected, `recalculated meanwhile, copy ${ends === 'fail' ? 'blocked' : 'worked'}: "${showing(slow)}"`);
    await slow.window.happyDOM?.close?.();
  }

  // The browser never says the sheet closed.
  const sheets = [];
  let answer = 'open'; // what the browser does with another share(): 'open' a sheet, or say one is still open
  const silent = mountForSharing({ share: (w) => (answer === 'open' ? new Promise((done) => { sheets.push(done); }) : Promise.reject(new w.DOMException('busy', 'InvalidStateError'))) });
  await silent.click('share-btn');
  await wait(1100);
  answer = 'busy';
  await silent.click('share-btn');
  ok(/share sheet is already open/.test(showing(silent)) && !/blocked/i.test(showing(silent)) && /[?&]g=80&/.test(silent.$('manual-copy-text').value) && silent.log.copied.length === 0,
     `pressed again while it is open: no error, clipboard untouched, link offered ("${showing(silent)}")`);
  answer = 'open';
  await silent.click('share-btn');
  ok(sheets.length === 2 && showing(silent) === '', 'and Share is never locked: as soon as the browser allows it, a new sheet opens');
  answer = 'busy';
  await wait(1100);
  await silent.click('share-btn');
  sheets[1]();
  await wait(5);
  ok(showing(silent) === '', 'when the sheet does report back, the panel goes');
  await silent.window.happyDOM?.close?.();
}

// ═══════════════ L3. Changed and changed back: the plan is current again, everywhere ═══════════════
// (Intensity is in test-browser.mjs: happy-dom's :checked goes out of date.)
{
  console.log('Changed back:');
  const t = mountForSharing({ share: async () => {} });
  const { $, set, commit, calc, fire, click, root, window } = t;
  let printed = 0;
  window.print = () => { printed++; };
  const TAIL = 'Your latest changes aren’t included.';
  /** Everything that says whether the plan is current. Fails if any of them disagree. */
  const plan = () => {
    const all = [root.result === 'outdated', root.state === 'stale', /^Inputs changed/.test($('calc-status').textContent), !$('calc-status').hidden, $('calc-btn-label').textContent === 'Recalculate'];
    assert.equal(new Set(all).size, 1, `disagree: ${all}`);
    return all[0] ? 'edited' : 'current';
  };
  const check = (id, on) => { $(id).checked = on; fire($(id), 'change'); };
  for (const [name, change, undo] of [
    ['guests', () => commit('guests', '90'), () => commit('guests', '80')],
    ['a cleared field', () => set('guests', ''), () => set('guests', '80')],
    ['hours', () => commit('hours', '6'), () => commit('hours', '4')],
    ['non-drinkers', () => commit('nonDrinkers', '9'), () => commit('nonDrinkers', '')],
    ['event type, with the mix it brings', () => commit('preset', 'nye'), () => commit('preset', 'birthday')],
    ['signature drink', () => check('sig-toggle', true), () => check('sig-toggle', false)],
  ]) {
    assert.equal(plan(), 'current', name);
    change();
    const during = plan();
    undo();
    ok(during === 'edited' && plan() === 'current', `${name}: changed, then changed back`);
  }
  commit('preset', 'nye');
  commit('preset', 'birthday');
  set('mix-beer', '50');
  ok(plan() === 'edited', 'a different mix alone counts as a change');
  commit('preset', 'birthday');
  ok(plan() === 'current', 'until the event brings its own mix back');

  for (const [id, done] of [['share-btn', 'Shared the plan'], ['copy-btn', 'Copied the list'], ['print-btn', 'The printout is the plan']]) {
    set('guests', '200');
    await click(id);
    const edited = $('action-status').textContent;
    set('guests', '80');
    const cleared = $('action-status').textContent === '' && root.actionStatus === 'idle';
    await click(id);
    const now = $('action-status').textContent;
    ok(edited === `${done} for 80 guests. ${TAIL}` && cleared && now === (id === 'copy-btn' ? 'Shopping list copied!' : ''), `${id}: warns while edited, takes it back once changed back, and doesn’t warn again`);
  }
  ok(printed === 2, 'and it printed both times');

  set('guests', '0');
  calc();
  ok(root.state === 'rejected' && root.result === 'outdated', 'a rejected Calculate: outdated');
  set('guests', '80');
  ok(root.state === 'shown' && plan() === 'current', 'and typing the old number back makes the plan current');

  commit('guests', '5');
  commit('nonDrinkers', '5');
  calc();
  commit('nonDrinkers', '30');
  ok(plan() === 'current', 'more non-drinkers than guests: capped to what this plan already used, so nothing changed');
  await window.happyDOM?.close?.();

  // A crash says nothing about whether the form was edited.
  const crashed = mount(`${SITE_URL}/?m=c&g=80&h=4&e=birthday&i=m&b=45&w=30&s=25&n=0&c=0`);
  const c = tools(crashed);
  crashed.console.error = () => {};
  const real = crashed.history.replaceState;
  crashed.history.replaceState = () => { throw new Error('boom'); };
  c.calc();
  ok(c.root.state === 'crashed' && c.root.result === 'current', 'a crash with nothing edited: the plan on screen is still current');
  c.set('guests', '90');
  const outdated = c.root.result;
  c.set('guests', '80');
  ok(outdated === 'outdated' && c.root.result === 'current' && c.root.state === 'crashed' && !c.$('calc-error').hidden, 'edits are followed there too, and the panel stays');
  crashed.history.replaceState = real;
  await crashed.happyDOM?.close?.();
}

// ═══════════════ M. Typing 0 guests is the same mistake as leaving it blank ═══════════════
{
  console.log('Zero guests:');
  const window = mount(`${SITE_URL}/`);
  const { $, commit, calc, root, query } = tools(window);
  commit('nonDrinkers', '10');
  commit('guests', '0');
  ok($('nonDrinkers').value === '10', 'typing 0 guests keeps the non-drinkers count');
  calc();
  ok(root.state === 'rejected' && $('nonDrinkers').value === '10', 'Calculate shows the error and still keeps it');
  commit('guests', '50');
  calc();
  ok(/[?&]g=50&/.test(query()) && /[?&]n=10\b/.test(query()), 'and it is used once Guests is fixed');
  await window.happyDOM?.close?.();
}

// ═══════════════ N. Exponents: 1e3 is a valid thing to type in a number field ═══════════════
{
  console.log('Exponents:');
  const window = mount(`${SITE_URL}/`);
  const { $, commit, calc, query } = tools(window);
  commit('guests', '1e3');
  commit('nonDrinkers', '1.5e2');
  commit('hours', '1e1');
  ok($('guests').value === '1000' && $('nonDrinkers').value === '150' && $('hours').value === '10', '1e3 guests, 1.5e2 non-drinkers, 1e1 hours read as 1000, 150, 10');
  calc();
  ok(/g=1000&h=10&/.test(query()) && /n=150\b/.test(query()), 'and are calculated that way');
  commit('guests', '12.7');
  ok($('guests').value === '12', 'decimals still round down to whole guests');
  await window.happyDOM?.close?.();
}

// ═══════════════ O. The privacy claims match the site ═══════════════
{
  console.log('Privacy copy:');
  const text = readPage('privacy/index.html').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const gaId = readPage('analytics-frame/index.html').match(/G-[A-Z0-9]{6,}/)[0];
  ok(text.includes('Google Analytics') && text.includes(`_ga_${gaId.slice(2)}`), 'the privacy page names Google Analytics and its cookies');
  ok(text.includes('only if you press “Allow”') && text.includes('analytics-consent') && text.includes('Cookie settings'), 'says it needs a yes, how the answer is stored and how to change it');
  const all = ['index.html', 'about/index.html', 'privacy/index.html'].map(readPage).join(' ');
  ok(!/uses? no cookies|no tracking|not currently use any analytics|inputs stay in your browser|never transmitted|Every page loads Google Analytics|gclid/i.test(all), 'and the old untrue claims are gone');
}

// ═══════════════ P. Every absolute address comes from SITE_URL ═══════════════
{
  console.log('Site address:');
  const pages = ['index.html', 'wedding-alcohol-calculator/index.html', 'about/index.html', 'privacy/index.html', 'terms/index.html', 'contact/index.html'];
  const attr = (page, pattern) => readPage(page).match(pattern)?.[1];
  ok(pages.every((p) => attr(p, /<link rel="canonical" href="([^"]+)"/) === `${SITE_URL}/${p.replace('index.html', '')}`), 'canonical links');
  ok(pages.every((p) => attr(p, /property="og:url" content="([^"]+)"/)?.startsWith(`${SITE_URL}/`)
    && attr(p, /property="og:image" content="([^"]+)"/) === `${SITE_URL}/og.png`
    && attr(p, /name="twitter:image" content="([^"]+)"/) === `${SITE_URL}/og.png`), 'social tags');
  ok(readPage('sitemap-0.xml').match(/<loc>[^<]+/g).every((l) => l.startsWith(`<loc>${SITE_URL}/`)), 'sitemap');
  ok(readPage('robots.txt').includes(`Sitemap: ${SITE_URL}/sitemap-index.xml`), 'robots.txt');
  ok(SITE_URL === `https://${readFileSync(join(root, 'wrangler.jsonc'), 'utf-8').match(/"name": "([^"]+)"/)[1]}.rushabhchiparikar5.workers.dev`, 'the address matches the Cloudflare project name');
  const others = pages.map(readPage).join(' ').match(/[\w.-]+\.workers\.dev/g).filter((host) => host !== new URL(SITE_URL).host);
  ok(others.length === 0, 'no other address for the site appears on any page');
}

// ═══════════════ Q. Consent: every page asks, no page loads Google itself ═══════════════
{
  console.log('Consent on every page:');
  const pages = ['index.html', 'wedding-alcohol-calculator/index.html', 'about/index.html', 'contact/index.html', 'privacy/index.html', 'terms/index.html', '404.html', '500.html'].map(readPage);
  const plain = pages.map((p) => p.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  ok(plain.every((t) => t.includes('Can we count your visit? We’d like to use Google Analytics to see how many people use this site. It sets cookies. Your plan is never sent to it. Privacy policy')), 'the banner, word for word');
  ok(pages.every((p) => /<button id="cookie-settings"/.test(p)), 'Cookie settings in the footer');
  ok(pages.every((p) => !/googletagmanager|google-analytics|gtag/.test(p)), 'no Google script or address in the page');
}

// ═══════════════ R. Terms: short, and no unfinished text anywhere ═══════════════
{
  console.log('Terms and placeholders:');
  const visible = (page) => bodyOf(page).replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const terms = visible('terms/index.html');
  ok(/estimates/.test(terms) && /Drink responsibly/.test(terms) && /legal drinking age/.test(terms), 'terms keep the estimate, responsible drinking and age notes');
  ok(!/jurisdiction|governed by|legal entity|template/i.test(terms), 'and have no legal entity or jurisdiction clause');
  const pages = ['index.html', 'wedding-alcohol-calculator/index.html', 'about/index.html', 'contact/index.html', 'privacy/index.html', 'terms/index.html', '404.html', '500.html'];
  const unfinished = pages.flatMap((p) => visible(p).match(/\[[^\]]*\]/g) ?? []);
  ok(unfinished.length === 0, `no [placeholder] text on any page${unfinished.length ? `: ${unfinished.join(' ')}` : ''}`);
}

// ═══════════════ S. One name, everywhere ═══════════════
{
  console.log('Name:');
  const files = ['index.html', 'wedding-alcohol-calculator/index.html', 'about/index.html', 'contact/index.html', 'privacy/index.html', 'terms/index.html', '404.html', '500.html'];
  const pages = files.map(readPage);
  ok(/<title>Pour Planner – Party Drinks Calculator<\/title>/.test(pages[0]) && /property="og:title" content="Pour Planner – Party Drinks Calculator"/.test(pages[0]), 'home page title');
  ok(pages.every((p) => p.includes('property="og:site_name" content="Pour Planner"') && /<header[\s\S]*Pour Planner[\s\S]*<\/header>/.test(p) && /<footer[\s\S]*Pour Planner[\s\S]*<\/footer>/.test(p)), 'header, footer and metadata');
  const window = mount(`${SITE_URL}/`);
  const { $, calc } = tools(window);
  let copied = '', shared = {};
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied = t; } } });
  Object.defineProperty(window.navigator, 'share', { configurable: true, value: async (d) => { shared = d; } });
  calc();
  $('copy-btn').click();
  $('share-btn').click();
  await wait(20);
  ok(copied.startsWith('Pour Planner — Shopping List') && shared.title === 'Pour Planner', 'copied list and share sheet');
  ok(window.document.querySelector('.print-brand')?.textContent === 'Pour Planner', 'printed list');
  const old = pages.concat(bundled).join(' ').match(/.{0,30}booze.{0,20}/gi);
  ok(!old, `the old name is gone from every page and the script${old ? `: ${old[0]}` : ''}`);
}

// ═══════════════ T. Header and footer: same-page links wherever the section is on the page ═══════════════
{
  console.log('Section links:');
  const files = ['index.html', 'wedding-alcohol-calculator/index.html', 'about/index.html', 'contact/index.html', 'privacy/index.html', 'terms/index.html', '404.html', '500.html'];
  for (const file of files) {
    const page = readPage(file);
    const has = (id) => new RegExp(`<(section|main)[^>]* id="${id}"`).test(page);
    const chrome = page.match(/<header[\s\S]*?<\/header>/)[0] + page.match(/<footer[\s\S]*<\/footer>/)[0];
    const links = [...chrome.matchAll(/<a href="(\/?)#([\w-]+)"[^>]*>([^<]*)</g)].map(([, slash, id, text]) => ({ here: !slash, id, text }));
    // On the wedding page "Party alcohol calculator" names the other calculator, the home page's.
    const wrong = links.filter((l) => l.here !== (has(l.id) && !(l.text === 'Party alcohol calculator' && file !== 'index.html')));
    ok(links.length === 7 && wrong.length === 0, `${file}${wrong.length ? `: wrong link ${JSON.stringify(wrong)}` : ''}`);
  }
}

console.log(`\n${pass} interaction checks passed.`);
