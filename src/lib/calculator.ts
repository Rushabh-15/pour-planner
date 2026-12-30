/**
 * The calculation engine. Pure functions only — no DOM, no globals — so it runs
 * identically on the server (Astro first paint) and in the browser (live
 * updates), and is trivial to unit-test.
 *
 * Every constant comes from calculator.config.ts. The flow is:
 *   inputs → total drinks → split by category → convert to purchasable units.
 */

import {
  DRINKS,
  DEFAULT_MIX,
  SOFT,
  SIGNATURE,
  VOLUME,
  PACK,
  PRICE,
  COST_RANGE_SPREAD,
  KEG_SUGGEST_THRESHOLD,
  WINE_SPLIT,
} from '../config/calculator.config';
import { usesCitrus } from '../config/cocktails.config';
import { num, plural, trim } from './format';
import type {
  CalcResult,
  CalculatorInputs,
  DrinkBreakdown,
  Intensity,
  KegComparison,
  ShoppingItem,
} from './types';

// ── tiny numeric guards ───────────────────────────────────────────────────
/** Coerce anything to a finite, non-negative number (never NaN/negative). */
const safe = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);
/**
 * Round up to a whole purchasable unit, clamped at 0. Subtracts a tiny epsilon
 * first so floating-point dust (e.g. 99.00000000000001 from 220 × 0.45) doesn't
 * push us into a needless extra serving; genuine fractions still round up.
 */
const ceil = (n: number): number => {
  const v = safe(n);
  return v <= 0 ? 0 : Math.ceil(v - 1e-9);
};

/**
 * Drinks consumed per drinker for the whole event.
 * First hour is thirstier than the rest; fractional hours scale linearly.
 */
export function drinksPerDrinker(hours: number, intensity: Intensity): number {
  const h = safe(hours);
  const first = DRINKS.firstHour[intensity];
  const later = DRINKS.laterHour[intensity];
  if (h <= 0) return 0;
  if (h <= 1) return first * h;
  return first + later * (h - 1);
}

/**
 * Greedy pack-out of a serving count into standard pack sizes.
 * Pack sizes must be sorted large→small and each divisible into the next.
 * Returns counts aligned to `sizes`; total always covers `servings` (rounds up).
 */
function packInto(servings: number, sizes: number[]): number[] {
  let remaining = ceil(servings);
  const counts = sizes.map(() => 0);
  for (let i = 0; i < sizes.length; i++) {
    const size = sizes[i];
    const isLast = i === sizes.length - 1;
    if (isLast) {
      counts[i] = Math.ceil(remaining / size); // round the smallest unit up
      remaining = 0;
    } else {
      counts[i] = Math.floor(remaining / size);
      remaining -= counts[i] * size;
    }
  }
  // If the small-unit remainder fills a whole bigger unit, prefer the bigger one.
  for (let i = counts.length - 1; i > 0; i--) {
    if (counts[i] * sizes[i] >= sizes[i - 1]) {
      counts[i - 1] += 1;
      counts[i] = 0;
    }
  }
  return counts;
}

/** Join non-empty "n × thing" fragments into "2 cases (24-pack) + 1 six-pack". */
function joinPacks(parts: Array<[count: number, label: string]>): string {
  const out = parts
    .filter(([c]) => c > 0)
    .map(([c, label]) => `${num(c)} ${label}`);
  return out.length ? out.join(' + ') : '—';
}

/**
 * Run the full calculation for a set of inputs.
 * Inputs are assumed already sanitized by url.ts / sanitizeInputs(), but every
 * step is defensive so it can never emit NaN or a negative quantity.
 */
export function calculate(inputs: CalculatorInputs): CalcResult {
  const guests = Math.min(safe(Math.floor(inputs.guests)), 1_000_000);
  const hours = safe(inputs.hours);
  const nonDrinkers = Math.min(safe(Math.floor(inputs.nonDrinkers)), guests);
  const drinkers = Math.max(0, guests - nonDrinkers);

  // Quick mode ignores the custom mix/intensity and uses balanced defaults,
  // applied here so the server first paint and client updates always match.
  const quick = inputs.mode === 'quick';
  const intensity = quick ? 'moderate' : inputs.intensity;
  const mix = quick ? DEFAULT_MIX : inputs.mix;

  // ── 1. Total alcoholic drinks ──────────────────────────────────────────
  const perDrinker = drinksPerDrinker(hours, intensity);
  const rawDrinks = drinkers * perDrinker * (1 + DRINKS.buffer);

  // ── 2. Split into whole servings by category (ceil → never short) ──────
  const total = mix.beer + mix.wine + mix.spirits || 1; // guard /0
  const beers = ceil((rawDrinks * mix.beer) / total);
  const wineGlasses = ceil((rawDrinks * mix.wine) / total);
  const cocktails = ceil((rawDrinks * mix.spirits) / total);
  const signatureCocktails =
    inputs.signatureCocktail && cocktails > 0
      ? Math.round(cocktails * SIGNATURE.shareOfSpirits)
      : 0;

  // ── 3. Non-alcoholic ───────────────────────────────────────────────────
  // Non-drinkers get (hours + 1) soft drinks each; drinkers get a small share.
  const softDrinks = ceil(
    nonDrinkers * (hours + 1) * SOFT.perNonDrinkerPerHour + drinkers * SOFT.perDrinker,
  );
  // Everyone needs water (at least the per-guest floor); non-drinkers reach for
  // it more, so more of them raises the total alongside the soft drinks.
  const waters = ceil(
    guests * Math.max(SOFT.waterMinPerGuest, hours * SOFT.waterPerGuestPerHour) +
      nonDrinkers * hours * SOFT.waterExtraPerNonDrinkerPerHour,
  );

  const breakdown: DrinkBreakdown = {
    totalDrinks: beers + wineGlasses + cocktails,
    beers,
    wineGlasses,
    cocktails,
    signatureCocktails,
    softDrinks,
    waters,
  };

  // ── 4. Convert to purchasable units → the shopping list ────────────────
  const shopping: ShoppingItem[] = [];

  // Beer: cases of 24 + 12-packs + six-packs (all 12oz US servings).
  if (beers > 0) {
    const [cases, twelvePacks, sixPacks] = packInto(beers, [
      PACK.beerCase,
      PACK.beer12Pack,
      PACK.beerSixPack,
    ]);
    const estCost =
      cases * PRICE.beerCase + twelvePacks * PRICE.beer12Pack + sixPacks * PRICE.beerSixPack;
    shopping.push({
      category: 'beer',
      label: 'Beer',
      packs: joinPacks([
        [cases, plural(cases, 'case (24-pack)', 'cases (24-pack)')],
        [twelvePacks, plural(twelvePacks, '12-pack')],
        [sixPacks, plural(sixPacks, 'six-pack')],
      ]),
      detail: `≈ ${num(beers)} × 12oz ${plural(beers, 'beer')}`,
      note:
        beers >= PACK.beer30Rack
          ? `Buying in bulk? A 30-rack (${PACK.beer30Rack} cans) is usually the cheapest per beer.`
          : undefined,
      query: 'case of beer 24 pack',
      estCost,
    });
  }

  // Wine: bottles, expressed with cases when large.
  if (wineGlasses > 0) {
    const bottles = ceil(wineGlasses / PACK.glassesPerBottle);
    const cases = Math.floor(bottles / PACK.wineCase);
    const loose = bottles - cases * PACK.wineCase;
    const packs =
      cases > 0
        ? `${num(bottles)} ${plural(bottles, 'bottle')} (≈ ${joinPacks([
            [cases, plural(cases, 'case')],
            [loose, plural(loose, 'bottle')],
          ])})`
        : `${num(bottles)} ${plural(bottles, 'bottle')}`;
    const redWhite = `≈ ${num(bottles * WINE_SPLIT.red)} red / ${num(
      bottles * WINE_SPLIT.white,
    )} white`;
    shopping.push({
      category: 'wine',
      label: 'Wine',
      packs,
      detail: `≈ ${num(wineGlasses)} ${plural(wineGlasses, 'glass', 'glasses')} · ${redWhite}`,
      note: 'A 750ml bottle pours about 5 glasses.',
      query: 'wine bottle 750ml',
      estCost: bottles * PRICE.wineBottle,
    });
  }

  // Spirits: 1.75L handles + 750ml bottles. Computed directly in ounces since
  // the two bottle sizes aren't evenly divisible (handle ≈ 2.33 × 750ml).
  if (cocktails > 0) {
    const spiritOz = cocktails * VOLUME.cocktailSpiritOz;
    let handles = Math.floor(spiritOz / VOLUME.handle1750Oz);
    const remOz = spiritOz - handles * VOLUME.handle1750Oz;
    let bottle750 = Math.ceil(remOz / VOLUME.bottle750Oz);
    // If the leftover 750s add up to a handle, buy the handle instead.
    if (bottle750 * VOLUME.bottle750Oz >= VOLUME.handle1750Oz) {
      handles += 1;
      bottle750 = 0;
    }
    const estCost = handles * PRICE.spiritsHandle + bottle750 * PRICE.spirits750;
    const sigNote =
      signatureCocktails > 0
        ? `Includes ≈ ${num(signatureCocktails)} ${
            inputs.signatureName?.trim() || SIGNATURE.defaultName
          }. `
        : '';
    shopping.push({
      category: 'spirits',
      label: 'Spirits',
      packs: joinPacks([
        [handles, plural(handles, 'handle (1.75L)', 'handles (1.75L)')],
        [bottle750, plural(bottle750, 'bottle (750ml)', 'bottles (750ml)')],
      ]),
      detail: `≈ ${num(cocktails)} ${plural(cocktails, 'cocktail')} at ${trim(
        VOLUME.cocktailSpiritOz,
      )}oz each`,
      note: `${sigNote}Split across the spirits you like (vodka, whiskey, rum…).`,
      query: 'vodka 1.75L handle',
      estCost,
    });

    // Mixers for the cocktails.
    const mixerOz = cocktails * VOLUME.cocktailMixerOz;
    const mixerBottles = ceil(mixerOz / PACK.mixerBottleOz);
    shopping.push({
      category: 'mixers',
      label: 'Mixers',
      packs: `${num(mixerBottles)} ${plural(mixerBottles, 'bottle (1L)', 'bottles (1L)')}`,
      detail: 'Tonic, club soda, juice, cola',
      note: `About ${trim(VOLUME.cocktailMixerOz)} oz per cocktail — grab a couple of varieties.`,
      query: 'club soda tonic water 1 liter',
      estCost: mixerBottles * PRICE.mixerBottle,
    });

    // Citrus / garnish. Scale ONLY to cocktails that actually use citrus. If the
    // signature drink is a no-citrus one (e.g. an Espresso Martini), its share of
    // the cocktails is excluded so we don't buy limes nobody will cut.
    const sigName = inputs.signatureName?.trim() || SIGNATURE.defaultName;
    const sigSkipsCitrus = signatureCocktails > 0 && !usesCitrus(sigName);
    const citrusCocktails = cocktails - (sigSkipsCitrus ? signatureCocktails : 0);
    const citrus = ceil(citrusCocktails / PACK.cocktailsPerCitrus);
    if (citrus > 0) {
      const garnishDetail = sigSkipsCitrus
        ? `For the cocktails — your ${sigName} needs no citrus`
        : signatureCocktails > 0
          ? 'For the cocktails and the signature drink'
          : 'For the cocktails';
      shopping.push({
        category: 'garnish',
        label: 'Citrus & garnish',
        packs: `${num(citrus)} ${plural(citrus, 'lime/lemon', 'limes/lemons')}`,
        detail: garnishDetail,
        query: 'limes lemons',
        estCost: citrus * PRICE.citrus,
      });
    }
  }

  // Ice — needed whenever anyone is drinking anything. Base is ~1.5 lb/guest
  // plus a little extra per cocktail; hot weather / chilling bottles runs higher.
  const iceLbs = guests * PACK.iceLbsPerGuest + cocktails * PACK.iceLbsPerCocktail;
  const iceBags = ceil(iceLbs / PACK.iceBagLbs);
  if (iceBags > 0) {
    // State every factor that goes into the total so the rule reproduces the
    // number: a flat per-guest base, plus extra ice for each cocktail shaken or
    // stirred. (Without the cocktail term the stated rate wouldn't match.)
    // Show the cocktail rate exactly (0.25, not trim()'d to 0.3) so the stated
    // rule reproduces the total: guests × 1.5 + cocktails × 0.25.
    const iceDetail =
      cocktails > 0
        ? `≈ ${num(iceLbs)} lb · ${trim(PACK.iceLbsPerGuest)} lb/guest + ${PACK.iceLbsPerCocktail} lb/cocktail`
        : `≈ ${num(iceLbs)} lb · ${trim(PACK.iceLbsPerGuest)} lb per guest`;
    shopping.push({
      category: 'ice',
      label: 'Ice',
      packs: `${num(iceBags)} ${plural(iceBags, 'bag')} (10 lb)`,
      detail: iceDetail,
      note: `Hot day or chilling bottles in coolers? Plan ~${trim(
        PACK.iceLbsPerGuestHot,
      )} lb per guest.`,
      query: 'bag of ice',
      estCost: iceBags * PRICE.iceBag,
    });
  }

  // Cups.
  const cupCount = ceil(guests * PACK.cupsPerGuest);
  const cupPacks = ceil(cupCount / PACK.cupsPerPack);
  if (cupPacks > 0) {
    shopping.push({
      category: 'cups',
      label: 'Cups',
      packs: `${num(cupPacks)} ${plural(cupPacks, 'pack')} of ${num(PACK.cupsPerPack)} (${num(
        cupPacks * PACK.cupsPerPack,
      )} cups)`,
      detail: `≈ ${trim(PACK.cupsPerGuest)} cups per guest · red-cup style`,
      query: 'red disposable party cups 16 oz',
      estCost: cupPacks * PRICE.cupsPack,
    });
  }

  // Soft drinks.
  if (softDrinks > 0) {
    const soft2L = ceil(softDrinks / PACK.soft2LServings);
    shopping.push({
      category: 'soft',
      label: 'Soft drinks',
      packs: `${num(soft2L)} × 2-liter ${plural(soft2L, 'bottle')}`,
      detail: `≈ ${num(softDrinks)} ${plural(softDrinks, 'serving')} for non-drinkers & mixers`,
      query: 'soda 2 liter variety',
      estCost: soft2L * PRICE.soft2L,
    });
  }

  // Water.
  if (waters > 0) {
    const waterCases = ceil(waters / PACK.waterPerCase);
    shopping.push({
      category: 'water',
      label: 'Water',
      packs: `${num(waterCases)} ${plural(waterCases, 'case')} of ${num(PACK.waterPerCase)}`,
      detail: `≈ ${num(waters)} ${plural(waters, 'bottle')} — keep everyone hydrated`,
      query: 'bottled water case 24',
      estCost: waterCases * PRICE.waterCase,
    });
  }

  // ── 5. Totals, cost range, keg comparison ──────────────────────────────
  const estCost = shopping.reduce((sum, item) => sum + item.estCost, 0);
  const estCostLow = Math.round(estCost * (1 - COST_RANGE_SPREAD));
  const estCostHigh = Math.round(estCost * (1 + COST_RANGE_SPREAD));

  const kegComparison = buildKegComparison(beers, shopping);

  const formula = buildFormula(guests, drinkers, hours, intensity, perDrinker, breakdown.totalDrinks);

  return {
    inputs,
    drinkers,
    breakdown,
    shopping,
    estCostLow,
    estCostHigh,
    kegComparison,
    formula,
    empty: guests <= 0 || hours <= 0 || breakdown.totalDrinks + softDrinks === 0,
  };
}

/** Cost of covering `beers` 12oz servings with cans/cases (greedy pack-out). */
function beerCansCost(beers: number): number {
  const [cases, twelvePacks, sixPacks] = packInto(beers, [
    PACK.beerCase,
    PACK.beer12Pack,
    PACK.beerSixPack,
  ]);
  return cases * PRICE.beerCase + twelvePacks * PRICE.beer12Pack + sixPacks * PRICE.beerSixPack;
}

/**
 * Compare buying the beer as cans/cases vs. a half-barrel keg — but fairly.
 *
 * A half-barrel only comes in one size (~165 12oz beers), so the comparison has
 * to be apples-to-apples about how many beers you actually get:
 *  • Below one keg's worth, the keg over-provides; we keep the real numbers and
 *    say BY HOW MANY beers it overshoots, so a 165-beer keg is never implied as
 *    "right-sized" for a 90-beer party.
 *  • At one keg or more, the fair plan is whole kegs for the bulk + a few cans
 *    for the leftover, which covers the SAME beer count as the all-cans option.
 */
function buildKegComparison(beers: number, shopping: ShoppingItem[]): KegComparison | null {
  if (beers < KEG_SUGGEST_THRESHOLD) return null;
  const servings = PACK.kegHalfBarrelServings; // ~165 per half-barrel
  // Cost of covering exactly the beers needed with cans/cases (matches the list).
  const cansCost = shopping.find((i) => i.category === 'beer')?.estCost ?? beerCansCost(beers);

  const wholeKegs = Math.floor(beers / servings);
  if (wholeKegs === 0) {
    // Below one keg: the smallest half-barrel pours MORE than the party needs.
    const kegCost = PRICE.kegHalfBarrel;
    return {
      needed: beers,
      kegCount: 1,
      kegServings: servings,
      overflow: servings - beers,
      remainder: 0,
      kegCost,
      cansCost,
      cheaper: kegCost <= cansCost ? 'keg' : 'cans',
      savings: Math.abs(kegCost - cansCost),
    };
  }

  // One or more whole kegs cover the bulk; the leftover is cheaper as cans, so
  // the keg "plan" (kegs + a few cans) covers the SAME beer count as all-cans.
  const remainder = beers - wholeKegs * servings;
  const kegCost = wholeKegs * PRICE.kegHalfBarrel + (remainder > 0 ? beerCansCost(remainder) : 0);
  return {
    needed: beers,
    kegCount: wholeKegs,
    kegServings: wholeKegs * servings,
    overflow: 0,
    remainder,
    kegCost,
    cansCost,
    cheaper: kegCost <= cansCost ? 'keg' : 'cans',
    savings: Math.abs(kegCost - cansCost),
  };
}

/** Plain-language version of the core math, shown beneath the total for trust. */
function buildFormula(
  guests: number,
  drinkers: number,
  hours: number,
  intensity: Intensity,
  perDrinker: number,
  totalDrinks: number,
): string {
  if (guests <= 0 || hours <= 0) {
    return 'Add guests and a duration to see the math.';
  }
  if (drinkers <= 0) {
    return (
      'Nobody is drinking alcohol, so there are no alcoholic drinks to calculate. ' +
      'The list covers ice, cups, soft drinks and water.'
    );
  }
  const first = DRINKS.firstHour[intensity];
  const later = DRINKS.laterHour[intensity];
  return (
    `${num(drinkers)} ${plural(drinkers, 'drinker')} × ` +
    `(${trim(first)} first hour + ${trim(later)}/hr after) ` +
    `+ ${Math.round(DRINKS.buffer * 100)}% buffer ` +
    `≈ ${num(totalDrinks)} drinks ` +
    `(${trim(Math.round(perDrinker * 10) / 10)} per drinker).`
  );
}
