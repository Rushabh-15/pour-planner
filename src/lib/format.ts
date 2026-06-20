/** Small formatting helpers shared by server and client. */

/** Whole number with thousands separators, e.g. 1234 → "1,234". */
export function num(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** Whole-dollar currency, e.g. 1234 → "$1,234". */
export function money(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

/** Pluralize a noun against a count: plural(1,'case') → "case", plural(3,'case') → "cases". */
export function plural(count: number, singular: string, pluralForm?: string): string {
  return count === 1 ? singular : pluralForm ?? singular + 's';
}

/** Trim a float for display: 4 → "4", 4.5 → "4.5". */
export function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}
