/**
 * Lightweight verification of the pure calc/url logic. Bundles the TS with
 * esbuild (already present via Vite) and runs assertions in Node.
 *   node scripts/test-calc.mjs
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const testSrc = `
import assert from 'node:assert';
import { calculate } from './src/lib/calculator.ts';
import { decode, encode, normalizeMix, sanitizeInputs } from './src/lib/url.ts';
import { defaultInputs, inputsForPreset } from './src/config/calculator.config.ts';
import { cocktailsForPreset } from './src/config/cocktails.config.ts';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

// 1. Default scenario: clean numbers, no float-dust over-count.
const d = calculate(defaultInputs());
ok(d.drinkers === 40, 'default drinkers = 40');
ok(d.breakdown.totalDrinks === 220, 'default total drinks = 220 (got ' + d.breakdown.totalDrinks + ')');
ok(d.breakdown.beers === 99 && d.breakdown.wineGlasses === 66 && d.breakdown.cocktails === 55,
   'default split 99/66/55 (got ' + [d.breakdown.beers,d.breakdown.wineGlasses,d.breakdown.cocktails].join('/') + ')');
ok(d.shopping.every(i => Number.isFinite(i.estCost) && i.estCost >= 0), 'all line costs finite & >= 0');

// 2. Zero guests → empty, nothing to buy, no NaN.
const z = calculate({ ...defaultInputs(), guests: 0 });
ok(z.empty === true && z.shopping.length === 0 && z.breakdown.totalDrinks === 0, 'zero guests → empty');

// 3. Everyone a non-drinker → alcohol 0, soft+water scale up.
const nd = calculate({ ...defaultInputs(), guests: 30, nonDrinkers: 30, hours: 3 });
ok(nd.breakdown.beers === 0 && nd.breakdown.wineGlasses === 0 && nd.breakdown.cocktails === 0, 'all non-drinkers → 0 alcohol');
ok(nd.breakdown.softDrinks > 0 && nd.breakdown.waters > 0, 'all non-drinkers → soft + water present');
ok(!nd.shopping.some(i => ['beer','wine','spirits'].includes(i.category)), 'no alcohol lines when all non-drinkers');
ok(nd.shopping.some(i => i.category === 'water'), 'water line present');

// 4. Huge numbers stay finite & non-negative.
const big = calculate({ ...defaultInputs(), guests: 100000, hours: 8, intensity: 'heavy' });
ok(Number.isFinite(big.estCostHigh) && big.estCostHigh > 0, 'huge party → finite cost');
ok(big.shopping.every(i => i.estCost >= 0 && Number.isFinite(i.estCost)), 'huge party → no NaN/negatives');
ok(big.kegComparison && big.kegComparison.kegCount > 0, 'huge party → keg suggested');

// 5. nonDrinkers cannot exceed guests.
const clampND = sanitizeInputs({ ...defaultInputs(), guests: 10, nonDrinkers: 999 });
ok(clampND.nonDrinkers === 10, 'non-drinkers clamped to guest count');

// 6. Mix normalization always totals 100.
const mn = normalizeMix({ beer: 80, wine: 80, spirits: 80 });
ok(mn.beer + mn.wine + mn.spirits === 100, 'mix normalizes to 100 (got ' + JSON.stringify(mn) + ')');
const mz = normalizeMix({ beer: 0, wine: 0, spirits: 0 });
ok(mz.beer + mz.wine + mz.spirits === 100, 'all-zero mix → still 100');

// 7. URL round-trip preserves inputs.
const base = defaultInputs();
const round = decode(encode(base));
ok(round.guests === base.guests && round.hours === base.hours && round.preset === base.preset
   && round.mix.beer === base.mix.beer && round.mode === base.mode, 'encode→decode round-trips');

// 8. Garbage URL params never break it.
const junk = decode('?g=abc&h=-5&b=999&w=-1&s=foo&n=999999&e=hacker');
ok(Number.isFinite(junk.guests) && junk.mix.beer + junk.mix.wine + junk.mix.spirits === 100, 'garbage URL sanitized');

// 9. Quick mode ignores custom mix, uses balanced defaults.
const q = calculate({ ...defaultInputs(), mode: 'quick', mix: { beer: 100, wine: 0, spirits: 0 } });
ok(q.breakdown.wineGlasses > 0 && q.breakdown.cocktails > 0, 'quick mode uses default split, not the 100% beer mix');

// 10. Per-page preset seeding (wedding landing page).
const wed = inputsForPreset('wedding');
ok(wed.preset === 'wedding' && wed.signatureCocktail === true && wed.hours === 5, 'inputsForPreset("wedding") seeds the Wedding event');

// 11. Signature cocktail suggestions are event-specific with a sane fallback.
ok(cocktailsForPreset('wedding').length === 5 && cocktailsForPreset('wedding')[0] === 'Margarita', 'wedding suggestions = 5, first is Margarita');
ok(cocktailsForPreset('gameday').includes('Michelada'), 'game day suggestions include Michelada');
ok(cocktailsForPreset('custom').length === 5, 'custom event falls back to 5 default cocktails');

console.log('\\n' + pass + ' checks passed.');
`;

const result = await build({
  stdin: { contents: testSrc, resolveDir: root, loader: 'ts', sourcefile: 'test.ts' },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  logLevel: 'silent',
});

const code = result.outputFiles[0].text;
await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
