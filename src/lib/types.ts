/**
 * Shared types for the How Much Booze calculator.
 * Kept dependency-free so both server (Astro frontmatter) and client can import.
 */

export type Mode = 'quick' | 'custom' | 'build';
export type Intensity = 'light' | 'moderate' | 'heavy';

/** Built-in event presets, plus 'custom' for when the user overrides a preset. */
export type PresetId =
  | 'wedding'
  | 'bbq'
  | 'birthday'
  | 'cocktail'
  | 'holiday'
  | 'nye'
  | 'gameday'
  | 'graduation'
  | 'custom';

/** Percentages that always reconcile to 100. */
export interface DrinkMix {
  beer: number;
  wine: number;
  spirits: number;
}

export interface CalculatorInputs {
  mode: Mode;
  guests: number;
  hours: number;
  preset: PresetId;
  intensity: Intensity;
  mix: DrinkMix;
  signatureCocktail: boolean;
  /** Free-text name for the signature drink (Build mode). User-provided → escape on render. */
  signatureName: string;
  nonDrinkers: number;
}

/** Counts of individual servings needed (already rounded to whole servings). */
export interface DrinkBreakdown {
  totalDrinks: number;
  beers: number;
  wineGlasses: number;
  cocktails: number;
  signatureCocktails: number;
  softDrinks: number;
  waters: number;
}

export type ShoppingCategory =
  | 'beer'
  | 'wine'
  | 'spirits'
  | 'mixers'
  | 'garnish'
  | 'ice'
  | 'cups'
  | 'soft'
  | 'water';

export interface ShoppingItem {
  category: ShoppingCategory;
  /** Human label, e.g. "Beer". */
  label: string;
  /** The purchasable headline, e.g. "7 cases (24-pack) + 1 six-pack". */
  packs: string;
  /** What the packs add up to, e.g. "≈ 174 × 12oz servings". */
  detail: string;
  /** Optional planning note, e.g. "Split across the spirits you like". */
  note?: string;
  /** Plain search query used for optional affiliate links. */
  query: string;
  /** Rough cost estimate for this line (USD). */
  estCost: number;
}

export interface KegComparison {
  /** Beers actually needed for the party. */
  needed: number;
  /** Whole half-barrel kegs in the keg plan (≥ 1). */
  kegCount: number;
  /** Beers those kegs pour (kegCount × ~165). */
  kegServings: number;
  /** Beers the keg(s) overshoot the need by when below one keg's worth (else 0). */
  overflow: number;
  /** Leftover beers covered by cans alongside whole kegs (0 when overflow > 0). */
  remainder: number;
  /** Cost of the keg plan: whole kegs (+ cans for any remainder), or one over-provisioning keg. */
  kegCost: number;
  /** Cost of covering the need entirely with cans/cases (matches the beer line). */
  cansCost: number;
  cheaper: 'keg' | 'cans';
  savings: number;
}

export interface CalcResult {
  inputs: CalculatorInputs;
  /** Guests who actually drink alcohol (guests − non-drinkers, clamped ≥ 0). */
  drinkers: number;
  breakdown: DrinkBreakdown;
  shopping: ShoppingItem[];
  estCostLow: number;
  estCostHigh: number;
  /** Present only when a keg is a sensible option for the beer volume. */
  kegComparison: KegComparison | null;
  /** Plain-language version of the core math, shown for trust. */
  formula: string;
  /** True when there is nothing to buy yet (no guests/hours). */
  empty: boolean;
}
