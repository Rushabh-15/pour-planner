/**
 * Signature-cocktail suggestions, by event type.
 *
 * When the user turns on a signature cocktail (Build Your Bar, or the
 * "Add a signature cocktail" checkbox), the calculator offers the 5 most
 * popular US signature drinks for the currently selected event as quick-picks.
 * The user can still type their own name — these are only suggestions.
 *
 * EDIT FREELY: this whole map is the single source of truth. Order matters
 * (first = shown first). Keep ~5 per event so the quick-pick row stays tidy.
 */

import type { PresetId } from '../lib/types';

/** Five popular signature cocktails for each event preset. */
export const SIGNATURE_COCKTAILS: Record<Exclude<PresetId, 'custom'>, string[]> = {
  wedding: ['Margarita', 'Moscow Mule', 'Espresso Martini', 'Aperol Spritz', 'French 75'],
  bbq: ['Margarita', 'Paloma', 'Moscow Mule', 'Mojito', 'Sangria'],
  birthday: ['Margarita', 'Espresso Martini', 'Cosmopolitan', 'Moscow Mule', 'Aperol Spritz'],
  cocktail: ['Old Fashioned', 'Espresso Martini', 'Margarita', 'Manhattan', 'Negroni'],
  holiday: ['Old Fashioned', 'Manhattan', 'Mulled Wine', 'Cranberry Moscow Mule', 'Hot Toddy'],
  nye: ['French 75', 'Champagne Cocktail', 'Espresso Martini', 'Cosmopolitan', 'Aperol Spritz'],
  gameday: ['Michelada', 'Bloody Mary', 'Margarita', 'Moscow Mule', 'Spiked Punch'],
  graduation: ['Margarita', 'Spiked Lemonade', 'Aperol Spritz', 'Moscow Mule', 'Jungle Juice (Punch)'],
};

/** Fallback list for a fully custom event (no preset selected). */
export const DEFAULT_COCKTAILS: string[] = [
  'Margarita',
  'Old Fashioned',
  'Espresso Martini',
  'Moscow Mule',
  'Aperol Spritz',
];

/** The 5 suggestions for an event preset id (falls back to the default list). */
export function cocktailsForPreset(preset: PresetId): string[] {
  return preset === 'custom'
    ? DEFAULT_COCKTAILS
    : SIGNATURE_COCKTAILS[preset] ?? DEFAULT_COCKTAILS;
}
