/** Builds the plain-text shopping list used by the Copy button. */

import { money, num, plural } from './format';
import { PRESETS } from '../config/calculator.config';
import type { CalcResult } from './types';

export function toPlainText(r: CalcResult): string {
  const presetLabel = PRESETS.find((p) => p.id === r.inputs.preset)?.label;
  const lines: string[] = [];

  lines.push('How Much Booze — Shopping List');
  lines.push('================================');
  lines.push('');

  // Event summary
  const summary = [
    presetLabel ? presetLabel : null,
    `${num(r.inputs.guests)} ${plural(r.inputs.guests, 'guest')}`,
    `${r.inputs.hours} ${plural(r.inputs.hours, 'hr')}`,
  ]
    .filter(Boolean)
    .join('  •  ');
  lines.push(summary);
  if (r.inputs.nonDrinkers > 0) {
    lines.push(`${num(r.inputs.nonDrinkers)} non-drinker/DD`);
  }
  lines.push(`Total drinks needed: ${num(r.breakdown.totalDrinks)}`);
  lines.push('');

  // The list
  lines.push('SHOPPING LIST');
  for (const item of r.shopping) {
    lines.push(`- ${item.label}: ${item.packs}`);
  }
  lines.push('');

  if (r.kegComparison) {
    const k = r.kegComparison;
    lines.push(
      `Beer tip: ${k.kegCount} half-barrel ${plural(k.kegCount, 'keg')} ` +
        `(~${num(k.kegServings)} beers) ≈ ${money(k.kegCost)} vs ${money(k.cansCost)} in cans.`,
    );
    lines.push('');
  }

  lines.push(`Estimated cost: ${money(r.estCostLow)}–${money(r.estCostHigh)} (rough estimate)`);
  lines.push('');
  lines.push('Calculated at howmuchbooze.com');

  return lines.join('\n');
}
