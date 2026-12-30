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
import { decode, encode, normalizeMix, readLink, sanitizeInputs } from './src/lib/url.ts';
import { defaultInputs, inputsForPreset, mixForIntensity, PRESETS } from './src/config/calculator.config.ts';
import { cocktailsForPreset, usesCitrus } from './src/config/cocktails.config.ts';
import { renderBreakdown, kegSummary } from './src/lib/render.ts';
import { SITE_URL } from './src/config/site.config.mjs';
import redirect from './redirect/worker.mjs';
import { EMPTY, FAILED, LOADING, planOf, transition, viewOf } from './src/lib/calc-state.ts';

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
const junk = decode('?g=80&h=-5&b=999&w=-1&s=foo&n=999999&e=hacker');
ok(junk.hours === 0 && junk.nonDrinkers === 80 && junk.mix.beer + junk.mix.wine + junk.mix.spirits === 100, 'garbage URL sanitized');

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

// 12. Ice line: the stated rule reproduces the shown total (no drift).
const ice = calculate({ ...defaultInputs(), preset: 'nye', guests: 40, hours: 5, intensity: 'heavy', mix: { beer: 25, wine: 40, spirits: 35 } });
const iceItem = ice.shopping.find((i) => i.category === 'ice');
ok(/1\\.5 lb\\/guest \\+ 0\\.25 lb\\/cocktail/.test(iceItem.detail), 'ice detail states both factors (got: ' + iceItem.detail + ')');
const statedIce = Math.ceil(40 * 1.5 + ice.breakdown.cocktails * 0.25);
ok(iceItem.detail.includes(statedIce + ' lb'), 'ice stated lb = guests×1.5 + cocktails×0.25 = ' + statedIce);

// 13. Non-citrus signature (Espresso Martini) buys less citrus than a citrus one.
const baseCk = { ...defaultInputs(), preset: 'cocktail', guests: 30, hours: 3, mix: { beer: 20, wine: 35, spirits: 45 }, signatureCocktail: true };
const citrusSig = calculate({ ...baseCk, signatureName: 'Margarita' });
const noCitrusSig = calculate({ ...baseCk, signatureName: 'Espresso Martini' });
const cz = (r) => r.shopping.find((i) => i.category === 'garnish')?.estCost ?? 0;
ok(cz(noCitrusSig) < cz(citrusSig), 'Espresso Martini signature buys less citrus than Margarita');
ok(noCitrusSig.shopping.find((i) => i.category === 'garnish').detail.includes('no citrus'), 'garnish note explains the no-citrus signature');
ok(!usesCitrus('Espresso Martini') && usesCitrus('Margarita'), 'usesCitrus: espresso martini = false, margarita = true');

// 14. More non-drinkers → more water AND more soft drinks (same guest count).
const w0 = calculate({ ...defaultInputs(), guests: 20, hours: 3, nonDrinkers: 0 });
const w10 = calculate({ ...defaultInputs(), guests: 20, hours: 3, nonDrinkers: 10 });
ok(w10.breakdown.waters > w0.breakdown.waters, 'non-drinkers raise water');
ok(w10.breakdown.softDrinks > w0.breakdown.softDrinks, 'non-drinkers raise soft drinks');

// 15. Keg comparison is fair: savings never exceeds the cans cost; fields present.
const kegBig = calculate({ ...defaultInputs(), preset: 'bbq', guests: 50, hours: 4, mix: { beer: 70, wine: 15, spirits: 15 } });
const kc = kegBig.kegComparison;
ok(kc && typeof kc.overflow === 'number' && typeof kc.remainder === 'number', 'keg comparison carries overflow + remainder');
ok(kc.savings <= kc.cansCost, 'keg savings never exceeds the cans cost (fair), got ' + kc.savings + ' vs ' + kc.cansCost);
ok(kegSummary(kc).length > 0, 'kegSummary renders a sentence');

// 16. Empty (hours 0) → breakdown shows nothing, not stray water/soft.
const z0 = calculate({ ...defaultInputs(), guests: 40, hours: 0 });
ok(z0.empty === true, 'hours 0 → empty');
ok(/Nothing to pour yet/.test(renderBreakdown(z0)), 'empty → breakdown shows nothing, not stray water');

// 17. Drinker intensity reshapes the mix from the Moderate baseline (totals 100).
const bdayBase = PRESETS.find((p) => p.id === 'birthday').mix; // 45/30/25
const mMod = mixForIntensity(bdayBase, 'moderate');
ok(mMod.beer === bdayBase.beer && mMod.wine === bdayBase.wine && mMod.spirits === bdayBase.spirits, 'Moderate = baseline unchanged');
const mHeavy = mixForIntensity(bdayBase, 'heavy');
const mLight = mixForIntensity(bdayBase, 'light');
ok(mHeavy.spirits > mMod.spirits && mLight.spirits < mMod.spirits, 'Heavy leans to spirits, Light away (H/M/L spirits ' + mHeavy.spirits + '/' + mMod.spirits + '/' + mLight.spirits + ')');
ok([mHeavy, mLight].every((m) => m.beer + m.wine + m.spirits === 100), 'reshaped mixes total 100');
// And it flows through preset seeding: Game day defaults to Heavy → spirits-leaning.
const gd = inputsForPreset('gameday');
ok(gd.mix.spirits > PRESETS.find((p) => p.id === 'gameday').mix.spirits, 'Game day (Heavy default) seeds a spirits-leaning mix (got ' + gd.mix.spirits + ')');

// 18. Lifecycle: every state × event lands where it should, and keeps the plan.
const planA = { inputs: defaultInputs(), result: d };
const planB = { inputs: defaultInputs(), result: big };
const S = {
  empty: EMPTY,
  shown: { status: 'shown', plan: planA },
  stale: { status: 'stale', plan: planA },
  rejected: { status: 'rejected', previous: planA },
  crashed: { status: 'crashed', previous: planA, rejected: false },
};
const go = (from, event) => transition(S[from], event);
for (const from of ['empty', 'shown', 'stale', 'rejected', 'crashed']) {
  const next = go(from, { type: 'calculated', plan: planB });
  ok(next.status === 'shown' && planOf(next) === planB, from + ' + calculated → shown, with the new plan');
  if (from === 'crashed') continue;
  for (const type of ['rejected', 'crashed']) {
    const after = go(from, { type });
    ok(after.status === type && planOf(after) === planOf(S[from]), from + ' + ' + type + ' → ' + type + ', plan kept');
  }
}
ok(go('empty', { type: 'edited', valid: true }) === EMPTY, 'empty + edited → no change');
ok(go('shown', { type: 'edited', valid: true }).status === 'stale', 'shown + edited → stale');
ok(go('stale', { type: 'edited', valid: true }) === S.stale, 'stale + edited → no change');

ok(go('rejected', { type: 'edited', valid: false }) === S.rejected, 'rejected + edited, still invalid → no change');
ok(go('rejected', { type: 'edited', valid: true }).status === 'stale', 'rejected + edited, now valid → stale');
ok(transition({ status: 'rejected', previous: null }, { type: 'edited', valid: true }) === EMPTY, 'same with no earlier plan → empty');

const crashedRejected = go('crashed', { type: 'rejected' });
ok(crashedRejected.status === 'crashed' && viewOf(crashedRejected).cue.kind === 'error', 'crashed + rejected → still crashed, with the input error');
ok(viewOf(transition(crashedRejected, { type: 'edited', valid: true })).cue === null, 'crashed + edited, now valid → input error clears, panel stays');

// Changed back: the form asks for the plan on screen again.
const back = { type: 'edited', valid: true, matches: true };
ok(go('shown', back) === S.shown, 'shown + edited, still the same plan → no change');
ok(['stale', 'rejected'].every((from) => go(from, back).status === 'shown' && planOf(go(from, back)) === planA), 'stale or rejected + changed back → shown, same plan');
ok(transition({ status: 'rejected', previous: null, missing: 'guests' }, back) === EMPTY, 'changed back with no plan → empty');
const crashes = (from, event) => { const st = transition(from, { type: 'crashed' }); const v = viewOf(event ? transition(st, event) : st); return [v.crashed, v.result, v.button].join(' '); };
ok(crashes(S.shown) === 'true current Calculate' && crashes(S.stale) === 'true outdated Recalculate', 'after a crash, the plan is outdated only if the form was edited');
ok(crashes(S.stale, back) === 'true current Calculate' && crashes(S.shown, { type: 'edited', valid: true, matches: false }) === 'true outdated Recalculate', 'and that follows later edits, while the panel stays');
const down = transition(S.shown, { type: 'crashed' });
ok(transition(down, back) === down, 'crashed + edited, nothing different → no change');
ok(viewOf(transition(down, { type: 'rejected', missing: 'hours' })).result === 'outdated', 'crashed + rejected → outdated');

// 19. Each state has exactly one look.
const look = (st) => { const v = viewOf(st); return [v.result, v.button, v.cue && v.cue.kind, v.crashed].join(' '); };
ok(look(S.empty) === 'none Calculate  false', 'empty view');
ok(look(S.shown) === 'current Calculate  false', 'shown view');
ok(look(S.stale) === 'outdated Recalculate stale false', 'stale view');
ok(look(S.rejected) === 'outdated Recalculate error false', 'rejected view, earlier plan');
ok(look({ status: 'rejected', previous: null }) === 'none Calculate error false', 'rejected view, no earlier plan');

// 20. Names inherited from Object.prototype are not valid codes.
for (const key of ['constructor', 'toString', '__proto__']) {
  const r = decode('?g=50&h=4&e=' + key + '&i=' + key + '&m=' + key);
  ok(r.intensity === 'moderate' && r.mode === 'custom' && r.preset === 'birthday', key + ' falls back to the defaults');
  ok(!/NaN|undefined/.test(calculate(r).formula + encode(r)), key + ' never reaches the formula or the URL');
}

// 21. readLink reports every parameter it could not use as given.
const notes = (q) => JSON.stringify(readLink(q).notes);
const clean = encode({ ...defaultInputs(), signatureCocktail: true, signatureName: 'Paloma' });
ok(notes(clean) === '{"ignored":[],"defaulted":[],"clamped":[],"needed":[]}', 'a link this app wrote needs no notes');
ok(notes('?utm_source=x') === '{"ignored":["utm_source"],"defaulted":[],"clamped":[],"needed":[]}', 'tracking tags are ignored');
const messy = readLink('?g=20&h=99&i=zzz&b=80&w=80&s=80&n=500&c=1&e=bbq&foo=1').notes;
ok(messy.ignored.join() === 'foo', 'unknown parameter → ignored');
ok(messy.defaulted.join() === 'm,i,sn', 'missing or unreadable → defaulted (got ' + messy.defaulted + ')');
ok(messy.clamped.join() === 'h,b,w,s,n', 'out of range → clamped (got ' + messy.clamped + ')');
ok(readLink('?g=NaN').notes.needed.join() === 'g', 'unreadable guests → needed');

// 22. Legacy quick / build links open in custom mode with exactly the same plan.
const planText = ({ inputs, ...rest }) => JSON.stringify(rest);
let compared = 0;
for (const mode of ['quick', 'build']) {
  for (const p of PRESETS) for (const intensity of ['light', 'moderate', 'heavy']) {
    for (const [guests, hours, nonDrinkers] of [[80, 5, 0], [1, 0.5, 0], [37, 3.5, 6], [1000, 12, 250], [30, 4, 30]]) {
      const old = { mode, guests, hours, preset: p.id, intensity, mix: p.mix, signatureCocktail: p.signatureCocktail, signatureName: 'Paloma', nonDrinkers };
      const opened = readLink(encode(old)).inputs;
      assert.equal(opened.mode, 'custom');
      assert.equal(planText(calculate(opened)), planText(calculate(old)), mode + ' ' + encode(old));
      compared++;
    }
  }
}
ok(compared === 240, compared + ' legacy quick/build links give the same full plan in custom mode');
const legacy = readLink('?m=q&g=80&h=5&e=wedding&i=h&b=35&w=45&s=20&n=0&c=0');
ok(calculate(legacy.inputs).breakdown.totalDrinks === 529, 'the 529-drink quick link still totals 529');
ok(legacy.notes.ignored.join() === 'i,b,w,s' && legacy.notes.defaulted.length === 0, 'notes say a quick link ignores i, b, w, s');
ok(readLink('?m=b&g=80&h=5&e=wedding&i=m&b=35&w=45&s=20&n=0&c=0').notes.defaulted.length === 0, 'a build link needs no notes');

// 23. The same in a hand-written link. (Links this app writes never contain exponents.)
const exp = readLink('?m=c&g=1e3&h=4&e=bbq&i=m&b=7e1&w=15&s=15&n=1e1&c=0');
ok(exp.inputs.guests === 1000 && exp.inputs.nonDrinkers === 10 && exp.inputs.mix.beer === 70, 'g=1e3 in a link means 1000');
ok(exp.notes.clamped.length === 0, 'and is not reported as adjusted');
ok(readLink('?g=50abc&h=4').inputs.guests === 50 && Number.isNaN(readLink('?g=1e999').inputs.guests), 'other odd values read as before');

// 22. The old address sends everything on, plan and all.
const oldSite = 'https://howmuchbooze.rushabhchiparikar5.workers.dev';
const visit = async (path) => { const r = await redirect.fetch(new Request(oldSite + path)); return [r.status, r.headers.get('location')]; };
const planPath = '/wedding-alcohol-calculator/?m=c&g=80&h=5&e=wedding&i=m&b=40&w=40&s=20&n=6&c=1&sn=Pi%C3%B1a+Colada%20%26%20lime';
ok(String(await visit(planPath)) === '301,' + SITE_URL + planPath, 'redirect: permanent, same path, exactly the same plan');
ok(JSON.stringify(readLink(new URL((await visit(planPath))[1]).search)) === JSON.stringify(readLink(new URL(oldSite + planPath).search)), 'redirect: the plan reads the same at the new address');
ok(String(await visit('/')) === '301,' + SITE_URL + '/', 'redirect: home page');
ok(String(await visit('/?m=q&g=80&h=5&e=wedding&utm_source=news')).endsWith('/?m=q&g=80&h=5&e=wedding&utm_source=news'), 'redirect: old quick links and campaign tags');
ok(new URL((await visit('//example.com/x'))[1]).origin === SITE_URL, 'redirect: can only ever lead to the new site');

// 23. Before the script has taken over.
ok(transition(LOADING, { type: 'started' }) === EMPTY, 'loading + started → empty');
ok(transition(LOADING, { type: 'failed' }) === FAILED, 'loading + failed → failed');
ok(transition(EMPTY, { type: 'failed' }) === EMPTY && transition(S.shown, { type: 'started' }) === S.shown, 'once started, neither applies');
ok(['started', 'rejected', 'crashed'].every((type) => transition(FAILED, { type }) === FAILED)
  && transition(FAILED, { type: 'edited', valid: true }) === FAILED && transition(FAILED, { type: 'calculated', plan: planA }) === FAILED, 'failed is final: only a reload gets out');
ok([LOADING, FAILED].every((st) => planOf(st) === null && viewOf(st).result === 'none' && viewOf(st).plan === null), 'neither has a plan');

// 24. A rejected Calculate remembers exactly what is missing, and the message names it.
const reject = (missing, from = EMPTY) => transition(from, { type: 'rejected', missing });
const cueText = (st) => viewOf(st).cue.text;
ok(viewOf(reject('guests')).missing === 'guests' && /guest/.test(cueText(reject('guests'))) && !/duration/.test(cueText(reject('guests'))), 'guests missing: "' + cueText(reject('guests')) + '"');
ok(viewOf(reject('hours')).missing === 'hours' && /duration/.test(cueText(reject('hours'))) && !/guest/.test(cueText(reject('hours'))), 'hours missing: "' + cueText(reject('hours')) + '"');
ok(cueText(reject('guests hours')) === 'Enter at least 1 guest and a duration to calculate.', 'both missing: the same message as before');
ok(/out of date/.test(cueText(reject('hours', S.shown))), 'with an earlier plan it still says the list is out of date');
const half = transition(reject('guests hours', S.shown), { type: 'edited', valid: false, missing: 'hours' });
ok(half.status === 'rejected' && half.missing === 'hours' && planOf(half) === planA, 'filling in one of two leaves the other');
const crashedMissing = reject('hours', transition(S.shown, { type: 'crashed' }));
ok(crashedMissing.status === 'crashed' && viewOf(crashedMissing).missing === 'hours', 'the same after a crash');
ok(viewOf(transition(crashedMissing, { type: 'edited', valid: true })).missing === null && viewOf(transition(S.shown, { type: 'crashed' })).cue === null, 'and it clears');
ok([EMPTY, LOADING, FAILED, S.shown, S.stale].every((st) => viewOf(st).missing === null), 'nothing is missing in any other state');

// 25. Links that can't be calculated all open the same way, and the notes say what they need.
for (const [q, missing, needed, clamped] of [
  ['g=abc&h=4', 'guests', 'g', ''], ['g=0&h=4', 'guests', 'g', ''], ['g=-5&h=4', 'guests', 'g', 'g'],
  ['g=80&h=0', 'hours', 'h', ''], ['g=80&h=-1', 'hours', 'h', 'h'], ['g=0&h=0', 'guests hours', 'g,h', ''],
]) {
  const entry = readLink('?m=c&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0&' + q);
  ok(entry.kind === 'incomplete' && entry.missing === missing && entry.notes.needed.join() === needed && entry.notes.clamped.join() === clamped, q + ' → incomplete, needs ' + missing);
}
ok(readLink('?e=bbq').kind === 'plan' && readLink('?utm_source=x').kind === 'fresh' && readLink('').kind === 'fresh', 'a link without g still uses the default, and one without a plan is a fresh visit');

// 26. Nobody drinks alcohol: the formula line agrees with the total and the list.
const dry = calculate({ ...defaultInputs(), guests: 8, nonDrinkers: 8 });
const listed = dry.shopping.map((i) => i.label.toLowerCase());
ok(/^Nobody is drinking alcohol, so there are no alcoholic drinks to calculate\./.test(dry.formula) && !/Add guests|duration/.test(dry.formula), 'all non-drinkers: "' + dry.formula + '"');
ok(dry.breakdown.totalDrinks === 0 && !listed.some((l) => /beer|wine|spirits|mixers|citrus/.test(l)), 'and the total is 0, with no alcohol on the list');
ok(listed.length === 4 && listed.every((l) => dry.formula.includes(l)), 'and it names exactly what is on the list (' + listed.join(', ') + ')');
ok(/drinks \\(/.test(calculate({ ...defaultInputs(), guests: 8, nonDrinkers: 7 }).formula) && /^Add guests/.test(calculate({ ...defaultInputs(), guests: 0 }).formula), 'one drinker, or no guests at all: as before');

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
