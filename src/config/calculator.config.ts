/**
 * Pour Planner — SINGLE SOURCE OF TRUTH for every tunable number.
 *
 * Conversions, ratios, per-person rules, packaging sizes, prices, presets and
 * limits all live here. Change a value here and the whole calculator + UI
 * follow. No magic numbers anywhere else in the codebase.
 *
 * Volumes are in US fluid ounces, weights in pounds, money in USD.
 */

import type { CalculatorInputs, DrinkMix, Intensity, PresetId } from '../lib/types';

// ─────────────────────────────────────────────────────────────────────────
// Core consumption model
// Rule of thumb: ~1 drink per guest per hour. We treat the FIRST hour as
// thirstier (arrival + social warm-up) than later hours, then add a buffer so
// hosts don't run out. This matches common event-planning guidance
// ("2–3 drinks the first hour, 1–2 per hour after").
// ─────────────────────────────────────────────────────────────────────────
export const DRINKS = {
  /** Drinks per drinker during the first hour, by intensity. */
  firstHour: { light: 1.5, moderate: 2, heavy: 2.5 } as Record<Intensity, number>,
  /** Drinks per drinker for each additional hour, by intensity. */
  laterHour: { light: 0.75, moderate: 1, heavy: 1.5 } as Record<Intensity, number>,
  /** Safety buffer added on top of the estimate (0.10 = +10%). */
  buffer: 0.1,
} as const;

/** Balanced default split — used by Quick mode and as the slider starting point. */
export const DEFAULT_MIX: DrinkMix = { beer: 50, wine: 30, spirits: 20 };

/** Suggested red/white split for wine (informational note only). */
export const WINE_SPLIT = { red: 0.5, white: 0.5 } as const;

/**
 * Percentage points the beer/wine/spirits mix shifts with drinker intensity.
 * Each preset's configured `mix` is the MODERATE baseline; Heavy moves this many
 * points into spirits (a stronger, more cocktail-forward crowd) and Light moves
 * them back out into beer + wine. The points are taken from / given to beer and
 * wine in proportion to their split, then renormalized to total 100%.
 */
export const INTENSITY_MIX_SHIFT = 10;

// ─────────────────────────────────────────────────────────────────────────
// Non-alcoholic consumption
// ─────────────────────────────────────────────────────────────────────────
export const SOFT = {
  /** Soft drinks a non-drinker has per hour (plus one on arrival, see math). */
  perNonDrinkerPerHour: 1,
  /** Small soft-drink allowance per drinker across the whole event. */
  perDrinker: 0.5,
  /**
   * Water servings per guest per hour. US event guidance is ~1–2 cups per guest
   * per hour; we use the low end (1) so hosts don't under-buy water.
   */
  waterPerGuestPerHour: 1,
  /** Floor: at least this many water servings per guest, any duration. */
  waterMinPerGuest: 1,
  /**
   * Extra water per non-drinker per hour, on top of the per-guest base. Non-
   * drinkers and designated drivers reach for water/soda instead of alcohol, so
   * more of them raises the water (and soft-drink) total. Keeps non-drinkers at
   * ~1.5 cups/hr — still inside the 1–2 cups/guest/hr guidance.
   */
  waterExtraPerNonDrinkerPerHour: 0.5,
  /** Share of guests assumed to skip alcohol when the host hasn't set a count. */
  typicalNonDrinkerShare: 0.2,
} as const;

// ─────────────────────────────────────────────────────────────────────────
// Signature cocktail
// ─────────────────────────────────────────────────────────────────────────
export const SIGNATURE = {
  /** When enabled, this share of all spirit drinks become the signature drink. */
  shareOfSpirits: 0.6,
  defaultName: 'Signature cocktail',
} as const;

// ─────────────────────────────────────────────────────────────────────────
// Drink → volume conversions
// ─────────────────────────────────────────────────────────────────────────
export const VOLUME = {
  beerServingOz: 12, // one beer
  wineGlassOz: 5, // a standard pour; 750ml ≈ 5 glasses
  wineBottleOz: 25.36, // 750 ml
  cocktailSpiritOz: 1.5, // spirit poured per cocktail (1.5–2 oz typical)
  cocktailMixerOz: 3, // mixer poured per cocktail (~2–3 oz typical)
  bottle750Oz: 25.36, // 750 ml spirits bottle
  handle1750Oz: 59.17, // 1.75 L "handle"
  softServingOz: 12,
  waterServingOz: 12,
} as const;

// ─────────────────────────────────────────────────────────────────────────
// Purchasable packaging — what you actually buy in a store
// ─────────────────────────────────────────────────────────────────────────
export const PACK = {
  beerCase: 24, // beers per case (a "case" = 24 in the US)
  beer30Rack: 30, // a "30-rack" — the cheapest-per-beer bulk format
  beer12Pack: 12,
  beerSixPack: 6,
  wineCase: 12, // bottles per case
  glassesPerBottle: 5, // floor(25.36 / 5) — a 750ml ≈ 5 × 5oz pours
  champagneFlutesPerBottle: 6, // 750ml sparkling ≈ 6 toast-size flutes
  kegHalfBarrelServings: 165, // 12oz servings in a half-barrel keg
  kegQuarterServings: 82, // 12oz servings in a quarter (pony) keg
  kegSixtelServings: 55, // 12oz servings in a sixtel (1/6 barrel)
  iceBagLbs: 10,
  iceLbsPerGuest: 1.5, // ~1–1.5 lb per guest
  iceLbsPerGuestHot: 2, // hot weather / chilling bottles in coolers
  iceLbsPerCocktail: 0.25, // cocktails chew through extra ice
  cupsPerPack: 50,
  cupsPerGuest: 2.5, // 2–3 disposable (red-cup style) per guest
  soft2LServings: 5, // ~5 × 12oz servings per 2-liter bottle
  waterPerCase: 24,
  mixerBottleOz: 33.8, // 1 L mixer bottle
  cocktailsPerCitrus: 8, // cocktails garnished per citrus fruit (~8 wedges)
} as const;

// ─────────────────────────────────────────────────────────────────────────
// Rough cost estimates (USD). Clearly an ESTIMATE — varies by region & brand.
// ─────────────────────────────────────────────────────────────────────────
export const PRICE = {
  beerCase: 22,
  beer12Pack: 14,
  beerSixPack: 9,
  wineBottle: 12,
  spiritsHandle: 25, // 1.75 L
  spirits750: 15,
  kegHalfBarrel: 160,
  iceBag: 3,
  cupsPack: 6,
  soft2L: 2.5,
  waterCase: 5,
  mixerBottle: 2.5,
  citrus: 0.5,
} as const;

/** Show a ± band around the point cost estimate (0.2 = ±20%). */
export const COST_RANGE_SPREAD = 0.2;

/** Show the keg-vs-cans comparison once beer volume reaches this many servings. */
export const KEG_SUGGEST_THRESHOLD = 80;

// ─────────────────────────────────────────────────────────────────────────
// Input limits / validation
// ─────────────────────────────────────────────────────────────────────────
export const LIMITS = {
  guests: { min: 0, max: 100000, default: 40 },
  hours: { min: 0, max: 48, default: 4, step: 0.5 },
  nonDrinkers: { min: 0, max: 100000, default: 0 },
} as const;

// ─────────────────────────────────────────────────────────────────────────
// Event-type presets — each pre-fills sensible defaults the user can override
// ─────────────────────────────────────────────────────────────────────────
export interface Preset {
  id: Exclude<PresetId, 'custom'>;
  label: string;
  emoji: string;
  hours: number;
  intensity: Intensity;
  mix: DrinkMix;
  signatureCocktail: boolean;
  blurb: string;
}

export const PRESETS: Preset[] = [
  {
    id: 'wedding', label: 'Wedding', emoji: '💍', hours: 5, intensity: 'moderate',
    mix: { beer: 35, wine: 45, spirits: 20 }, signatureCocktail: true,
    blurb: 'Wine-forward, long reception, signature cocktail.',
  },
  {
    id: 'bbq', label: 'Backyard BBQ', emoji: '🍔', hours: 4, intensity: 'moderate',
    mix: { beer: 70, wine: 15, spirits: 15 }, signatureCocktail: false,
    blurb: 'Beer-heavy and casual.',
  },
  {
    id: 'birthday', label: 'Birthday', emoji: '🎂', hours: 4, intensity: 'moderate',
    mix: { beer: 45, wine: 30, spirits: 25 }, signatureCocktail: false,
    blurb: 'Balanced mix for a mixed crowd.',
  },
  {
    id: 'cocktail', label: 'Cocktail party', emoji: '🍸', hours: 3, intensity: 'moderate',
    mix: { beer: 20, wine: 35, spirits: 45 }, signatureCocktail: true,
    blurb: 'Spirits-forward with a signature drink.',
  },
  {
    id: 'holiday', label: 'Holiday / dinner', emoji: '🦃', hours: 4, intensity: 'moderate',
    mix: { beer: 25, wine: 55, spirits: 20 }, signatureCocktail: false,
    blurb: 'Wine-led dinner gathering.',
  },
  {
    id: 'nye', label: 'New Year’s Eve', emoji: '🥂', hours: 5, intensity: 'heavy',
    mix: { beer: 25, wine: 40, spirits: 35 }, signatureCocktail: true,
    blurb: 'Bubbly and spirits, runs late.',
  },
  {
    id: 'gameday', label: 'Game day', emoji: '🏈', hours: 4, intensity: 'heavy',
    mix: { beer: 75, wine: 5, spirits: 20 }, signatureCocktail: false,
    blurb: 'Beer-dominant tailgate.',
  },
  {
    id: 'graduation', label: 'Graduation', emoji: '🎓', hours: 4, intensity: 'moderate',
    mix: { beer: 50, wine: 25, spirits: 25 }, signatureCocktail: false,
    blurb: 'Daytime party, mixed ages.',
  },
];

/** The hint under Event type. */
export const presetBlurb = (id: PresetId): string =>
  PRESETS.find((p) => p.id === id)?.blurb ?? 'Custom mix — tune the ratio below.';

export const DEFAULT_PRESET: Exclude<PresetId, 'custom'> = 'birthday';

/**
 * Reshape a baseline (Moderate) mix for a drinker intensity. Heavy leans the mix
 * toward spirits, Light toward beer + wine, by INTENSITY_MIX_SHIFT points (taken
 * from / given to beer and wine in proportion to their split); Moderate returns
 * the baseline unchanged. Always returns whole percentages that total 100.
 *
 * Pure + shared so the server first paint, the live sliders and the preset/
 * intensity handlers all derive the exact same mix from one rule.
 */
export function mixForIntensity(base: DrinkMix, intensity: Intensity): DrinkMix {
  const shift =
    intensity === 'heavy' ? INTENSITY_MIX_SHIFT : intensity === 'light' ? -INTENSITY_MIX_SHIFT : 0;
  if (shift === 0) return { ...base };
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const spirits = clamp(base.spirits + shift);
  const moved = spirits - base.spirits; // signed amount spirits actually changed by
  const bw = base.beer + base.wine;
  const beer = bw > 0 ? clamp(base.beer - moved * (base.beer / bw)) : clamp(-moved / 2);
  const wine = bw > 0 ? clamp(base.wine - moved * (base.wine / bw)) : clamp(-moved / 2);
  // Round to whole percents, then fix any ±1 rounding drift on the largest bucket.
  let rb = Math.round(beer);
  let rw = Math.round(wine);
  let rs = Math.round(spirits);
  const drift = 100 - (rb + rw + rs);
  if (drift !== 0) {
    const largest = Math.max(rb, rw, rs);
    if (largest === rb) rb += drift;
    else if (largest === rw) rw += drift;
    else rs += drift;
  }
  return { beer: rb, wine: rw, spirits: rs };
}

/**
 * Build a clean inputs object pre-filled from an event preset. Used for the
 * server-rendered first paint and as each page's default (e.g. the wedding
 * landing page seeds the calculator with the Wedding preset).
 */
export function inputsForPreset(
  presetId: Exclude<PresetId, 'custom'> = DEFAULT_PRESET,
): CalculatorInputs {
  const preset =
    PRESETS.find((p) => p.id === presetId) ?? PRESETS.find((p) => p.id === DEFAULT_PRESET)!;
  return {
    // The Quick/Custom/Build tabs were removed — the calculator always runs in
    // 'custom' so the live mix + intensity apply. Older shared links ('quick',
    // 'build') are converted to the same plan in 'custom' by decode() in url.ts.
    mode: 'custom',
    guests: LIMITS.guests.default,
    hours: preset.hours,
    preset: preset.id,
    intensity: preset.intensity,
    mix: mixForIntensity(preset.mix, preset.intensity),
    signatureCocktail: preset.signatureCocktail,
    signatureName: SIGNATURE.defaultName,
    nonDrinkers: LIMITS.nonDrinkers.default,
  };
}

/** Default inputs used for the server-rendered first paint (Birthday preset). */
export function defaultInputs(): CalculatorInputs {
  return inputsForPreset(DEFAULT_PRESET);
}
