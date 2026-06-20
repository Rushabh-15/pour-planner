/**
 * Integration test for the interactive island. Loads the built HTML into
 * happy-dom, executes the bundled client controller against it, and simulates
 * real user interactions to confirm live updates, slider reconciliation, mode
 * switching, presets and the copy action all work.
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'dist', 'index.html'), 'utf-8');
const bodyInner = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1];

// Bundle the client controller as an IIFE we can run inside the happy-dom context.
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

const window = new Window({ url: 'https://howmuchbooze.com/' });
const document = window.document;
document.body.innerHTML = bodyInner;

// Run the controller with the happy-dom window as its global scope.
vm.createContext(window);
vm.runInContext(bundled, window);

const $ = (id) => document.getElementById(id);
const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Emulate native radio-group exclusivity (browsers uncheck siblings on click;
// happy-dom doesn't when .checked is set programmatically).
const selectRadio = (name, value) => {
  for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === value;
  fire(document.querySelector(`input[name="${name}"][value="${value}"]`), 'change');
};

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

// 1. Island hydrated and rendered the default result.
const total0 = $('out-total').textContent.trim();
ok(total0 === '220', `initial render shows default total (got ${total0})`);
ok($('shopping-list').querySelectorAll('li').length >= 6, 'shopping list rendered with items');

// 2. Changing guests updates results live.
$('guests').value = '100';
fire($('guests'), 'input');
const total1 = Number($('out-total').textContent.replace(/,/g, ''));
ok(total1 > 220, `more guests → more drinks (220 → ${total1})`);

// 3. Mix sliders reconcile to 100%.
$('mix-beer').value = '80';
fire($('mix-beer'), 'input');
const b = Number($('mix-beer').value), w = Number($('mix-wine').value), s = Number($('mix-spirits').value);
ok(b + w + s === 100, `sliders reconcile to 100 (got ${b}+${w}+${s})`);
ok($('out-beer').textContent.trim() === '80%', 'beer output label updated to 80%');
ok($('preset').value === 'custom', 'manual mix flips preset to Custom');

// 4. Quick mode hides the advanced controls.
selectRadio('mode', 'quick');
ok(document.querySelector('[data-group="advanced"]').hidden === true, 'Quick mode hides advanced controls');

// 5. Applying a preset updates duration + mix.
selectRadio('mode', 'custom');
$('preset').value = 'gameday';
fire($('preset'), 'change');
ok(Number($('mix-beer').value) === 75, `Game day preset sets beer-heavy mix (got ${$('mix-beer').value})`);
ok($('hours').value === '4', 'preset set duration to 4h');

// 6. Build mode auto-enables the signature cocktail + name field.
selectRadio('mode', 'build');
ok($('sig-toggle').checked === true, 'Build mode enables signature cocktail');
ok(document.querySelector('[data-group="sig-name"]').hidden === false, 'Build mode reveals the name field');

// 6b. Event-specific cocktail suggestions render and are click-to-fill.
// Preset is still Game day from check #5, so its 5 suggestions should show.
const chips = document.querySelectorAll('#sig-suggestions [data-cocktail]');
ok(chips.length === 5, `5 cocktail suggestions render for the event (got ${chips.length})`);
const wantCocktail = chips[0].getAttribute('data-cocktail');
chips[0].dispatchEvent(new window.Event('click', { bubbles: true }));
ok($('sig-name').value === wantCocktail, `clicking a suggestion fills the name (got "${$('sig-name').value}")`);

// 7. Empty/zero guests degrades gracefully (no NaN).
$('guests').value = '0';
fire($('guests'), 'input');
ok($('out-total').textContent.trim() === '0', 'zero guests → 0 total, no NaN');
ok(!/NaN/.test($('shopping-list').textContent), 'no NaN in shopping list');

// 8. Copy uses the clipboard with the shopping-list text.
$('guests').value = '50';
fire($('guests'), 'input');
let copied = '';
Object.defineProperty(window.navigator, 'clipboard', {
  configurable: true,
  value: { writeText: async (t) => { copied = t; } },
});
$('copy-btn').dispatchEvent(new window.Event('click', { bubbles: true }));
await wait(20);
ok(/Shopping List/i.test(copied) && /SHOPPING LIST/.test(copied), 'Copy writes the list to clipboard');

// 9. URL stays in sync for sharing (debounced ~250ms).
await wait(350);
ok(/[?&]g=50\b/.test(window.location.search), `URL reflects state for sharing (${window.location.search})`);

// 10. Multi-page: the wedding landing page is generated with its own defaults + JSON-LD.
const weddingHtml = readFileSync(join(root, 'dist', 'wedding-alcohol-calculator', 'index.html'), 'utf-8');
ok(/data-default-preset="wedding"/.test(weddingHtml), 'wedding page seeds the calculator with the Wedding event');
ok(/Wedding Alcohol Calculator/.test(weddingHtml) && /"@type":"FAQPage"/.test(weddingHtml),
   'wedding page has its H1 + FAQPage JSON-LD');

console.log(`\n${pass} interaction checks passed.`);
await window.happyDOM?.close?.();
