/** Builds the plain-text shopping list used by the Copy button. */

import { money, num, plural } from './format';
import { SITE_HOST, SITE_NAME } from '../config/site.config.mjs';
import { PRESETS } from '../config/calculator.config';
import { kegSummary } from './render';
import type { CalcResult } from './types';

export function toPlainText(r: CalcResult): string {
  const presetLabel = PRESETS.find((p) => p.id === r.inputs.preset)?.label;
  const lines: string[] = [];

  lines.push(`${SITE_NAME} — Shopping List`);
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
    lines.push(`Beer tip: ${kegSummary(r.kegComparison)}`);
    lines.push('');
  }

  lines.push(`Estimated cost: ${money(r.estCostLow)}–${money(r.estCostHigh)} (rough estimate)`);
  lines.push('');
  lines.push(`Calculated at ${SITE_HOST}`);

  return lines.join('\n');
}
