/**
 * URL <-> state. All sharing/saving uses URL params only — no storage, no
 * cookies. encode() builds a shareable query string; decode() restores it,
 * clamped and normalized so a hand-edited URL can never break the calculator.
 */

import { DEFAULT_MIX, LIMITS, SIGNATURE, defaultInputs } from '../config/calculator.config';
import { missingEssential } from './calc-state';
import type { Missing } from './calc-state';
import type { CalculatorInputs, DrinkMix, Intensity, Mode, PresetId } from './types';

const MODE_TO_CODE: Record<Mode, string> = { quick: 'q', custom: 'c', build: 'b' };
// Maps, not objects: a link's `i=constructor` must not find Object.prototype.
const CODE_TO_MODE = new Map<string, Mode>([['q', 'quick'], ['c', 'custom'], ['b', 'build']]);
const INT_TO_CODE: Record<Intensity, string> = { light: 'l', moderate: 'm', heavy: 'h' };
const CODE_TO_INT = new Map<string, Intensity>([['l', 'light'], ['m', 'moderate'], ['h', 'heavy']]);
const VALID_PRESETS: PresetId[] = [
  'wedding', 'bbq', 'birthday', 'cocktail', 'holiday', 'nye', 'gameday', 'graduation', 'custom',
];

const clamp = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, n));

/**
 * Read a number a person typed or put in a link; NaN if it isn't one. Not
 * parseInt: that reads 1e3 as 1.
 */
export function readNumber(text: string): number {
  const n = parseFloat(text);
  return Number.isFinite(n) ? n : NaN;
}
/** The same, as a whole number. */
export const readWhole = (text: string): number => Math.trunc(readNumber(text));

/** Parse an int from a string, falling back to a default on garbage. */
function int(value: string | null, fallback: number): number {
  if (value == null) return fallback;
  const n = readWhole(value);
  return Number.isNaN(n) ? fallback : n;
}

function float(value: string | null, fallback: number): number {
  if (value == null) return fallback;
  const n = readNumber(value);
  return Number.isNaN(n) ? fallback : n;
}

/** Force a mix to whole percentages that sum to exactly 100. */
export function normalizeMix(mix: DrinkMix): DrinkMix {
  let beer = clamp(Math.round(mix.beer), 0, 100);
  let wine = clamp(Math.round(mix.wine), 0, 100);
  let spirits = clamp(Math.round(mix.spirits), 0, 100);
  const sum = beer + wine + spirits;
  if (sum === 0) return { beer: 34, wine: 33, spirits: 33 };
  if (sum !== 100) {
    // Scale proportionally, then fix any rounding drift on the largest bucket.
    beer = Math.round((beer / sum) * 100);
    wine = Math.round((wine / sum) * 100);
    spirits = 100 - beer - wine;
    if (spirits < 0) {
      // Rare rounding overshoot: trim from the biggest of beer/wine.
      if (beer >= wine) beer += spirits;
      else wine += spirits;
      spirits = 0;
    }
  }
  return { beer, wine, spirits };
}

/** Whole non-drinkers within their limits and no more than `guests`, unless that is missing (blank or 0). */
export function clampNonDrinkers(nonDrinkers: number, guests: number): number {
  const { min, max } = LIMITS.nonDrinkers;
  return clamp(Math.round(nonDrinkers), min, guests > 0 ? Math.min(max, guests) : max);
}

/** Clamp/normalize a raw inputs object so calculate() always gets clean data. */
export function sanitizeInputs(raw: CalculatorInputs): CalculatorInputs {
  const guests = clamp(Math.round(raw.guests), LIMITS.guests.min, LIMITS.guests.max);
  return {
    mode: raw.mode,
    guests,
    hours: clamp(raw.hours, LIMITS.hours.min, LIMITS.hours.max),
    preset: VALID_PRESETS.includes(raw.preset) ? raw.preset : 'custom',
    intensity: raw.intensity,
    mix: normalizeMix(raw.mix),
    signatureCocktail: !!raw.signatureCocktail,
    signatureName: (raw.signatureName || '').slice(0, 60),
    nonDrinkers: clampNonDrinkers(raw.nonDrinkers, guests),
  };
}

/** Serialize inputs into a compact, shareable query string (no leading '?'). */
export function encode(inputs: CalculatorInputs): string {
  const p = new URLSearchParams();
  p.set('m', MODE_TO_CODE[inputs.mode]);
  p.set('g', String(inputs.guests));
  p.set('h', String(inputs.hours));
  p.set('e', inputs.preset); // 'e' for event preset
  p.set('i', INT_TO_CODE[inputs.intensity]);
  p.set('b', String(inputs.mix.beer));
  p.set('w', String(inputs.mix.wine));
  p.set('s', String(inputs.mix.spirits));
  p.set('n', String(inputs.nonDrinkers));
  p.set('c', inputs.signatureCocktail ? '1' : '0');
  if (inputs.signatureCocktail && inputs.signatureName) {
    p.set('sn', inputs.signatureName);
  }
  return p.toString();
}

/** Whether two sets of inputs are the same plan. The one test of "has it been edited?". */
export const samePlan = (a: CalculatorInputs, b: CalculatorInputs): boolean =>
  encode(a) === encode(b);

/** Every query parameter encode() can write. A link with any of them holds a plan. */
export const PLAN_PARAMS = ['m', 'g', 'h', 'e', 'i', 'b', 'w', 's', 'n', 'c', 'sn'] as const;
/** Legacy quick links carry these but never used them. */
const QUICK_IGNORES: ReadonlySet<string> = new Set(['i', 'b', 'w', 's']);
const NUMBER_PARAMS: ReadonlySet<string> = new Set(['g', 'h', 'b', 'w', 's', 'n']);

type PlanParam = (typeof PLAN_PARAMS)[number];

/** Parameters that could not be used as given (by their name in the URL). */
export interface LinkNotes {
  /** Not used at all: not part of a plan, or not used by a legacy quick link. */
  ignored: string[];
  /** Missing or unreadable, so a default was used. */
  defaulted: PlanParam[];
  /** Readable but adjusted to fit the allowed range. */
  clamped: PlanParam[];
  /** Guests or hours that no plan can be made from (unreadable, 0 or less): the user has to fill it in. */
  needed: PlanParam[];
}

/** What the page was opened with. */
export type PageEntry =
  /** Nothing to restore: show this page's own default form. */
  | { kind: 'fresh'; notes: LinkNotes }
  /** A shared plan that can be calculated: restore its inputs and show its result. */
  | { kind: 'plan'; inputs: CalculatorInputs; notes: LinkNotes }
  /** A shared plan that can't be, yet: restore the rest and ask for what is missing. */
  | { kind: 'incomplete'; inputs: CalculatorInputs; missing: Missing; notes: LinkNotes };

/** Decide what a query string opens. The one place that reads a link. */
export function readLink(search: string): PageEntry {
  const p = new URLSearchParams(search);
  const notes: LinkNotes = {
    ignored: [...new Set(p.keys())].filter((key) => !PLAN_PARAMS.includes(key as PlanParam)),
    defaulted: [],
    clamped: [],
    needed: [],
  };
  // utm_*, fbclid, gclid… on their own are not a plan.
  if (!PLAN_PARAMS.some((key) => p.has(key))) return { kind: 'fresh', notes };

  const inputs = decode(search);
  const written = new URLSearchParams(encode(inputs)); // what was actually used
  const quick = p.get('m') === MODE_TO_CODE.quick;
  const missing = missingEssential(inputs);
  if (missing?.includes('guests')) notes.needed.push('g');
  if (missing?.includes('hours')) notes.needed.push('h');
  for (const key of PLAN_PARAMS) {
    if (quick && QUICK_IGNORES.has(key)) {
      if (p.has(key)) notes.ignored.push(key);
      continue;
    }
    if (key === 'm' && CODE_TO_MODE.has(p.get('m') ?? '')) continue; // legacy codes are fine
    const given = p.get(key);
    const used = written.get(key);
    if (key === 'g' && Number.isNaN(inputs.guests)) continue; // needed, and nothing else to say
    if (key === 'sn') {
      if (!inputs.signatureCocktail) continue; // the name isn't used
      if (given === null) notes.defaulted.push(key);
      else if (given !== used) notes.clamped.push(key);
    } else if (given === null) notes.defaulted.push(key);
    else if (NUMBER_PARAMS.has(key)) {
      if (Number.isNaN(parseFloat(given))) notes.defaulted.push(key);
      else if (Number(given) !== Number(used)) notes.clamped.push(key);
    } else if (given !== used) notes.defaulted.push(key);
  }
  return missing ? { kind: 'incomplete', inputs, missing, notes } : { kind: 'plan', inputs, notes };
}

/** Restore inputs from a query string (with or without leading '?'). */
export function decode(search: string): CalculatorInputs {
  const base = defaultInputs();
  if (!search || search === '?') return sanitizeInputs(base);
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);

  const mode = CODE_TO_MODE.get(p.get('m') ?? '') ?? base.mode;
  const intensity = CODE_TO_INT.get(p.get('i') ?? '') ?? base.intensity;
  const presetRaw = p.get('e') as PresetId | null;

  // Legacy links: 'quick' always used a moderate, balanced plan whatever i/b/w/s
  // said, so open it as the custom plan that spells that out. 'build' already
  // calculated exactly like 'custom'.
  const quick = mode === 'quick';

  const raw: CalculatorInputs = {
    mode: 'custom',
    // Unreadable stays NaN: the one value nobody can guess. See 'incomplete'.
    guests: p.has('g') ? readWhole(p.get('g')!) : base.guests,
    hours: float(p.get('h'), base.hours),
    preset: presetRaw && VALID_PRESETS.includes(presetRaw) ? presetRaw : base.preset,
    intensity: quick ? 'moderate' : intensity,
    mix: quick
      ? DEFAULT_MIX
      : {
          beer: int(p.get('b'), base.mix.beer),
          wine: int(p.get('w'), base.mix.wine),
          spirits: int(p.get('s'), base.mix.spirits),
        },
    signatureCocktail: p.has('c') ? p.get('c') === '1' : base.signatureCocktail,
    signatureName: p.get('sn') ?? SIGNATURE.defaultName,
    nonDrinkers: int(p.get('n'), base.nonDrinkers),
  };
  return sanitizeInputs(raw);
}
