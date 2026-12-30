/**
 * What the space under Copy / Print / Share says. It is one value, so two messages
 * can't show together. Pure — no DOM — like calc-state.ts.
 *
 *   idle ──share pressed──▶ sharing
 *   any ──an attempt ends──▶ afterAttempt()
 *   any ──a new plan is calculated, or Dismiss──▶ idle
 *   "latest changes aren't included" ──those are undone──▶ idle
 *
 * An attempt can end long after it began, so it carries the plan it was for.
 */

import type { Plan } from './calc-state';
import { num, plural } from './format';
import type { ShareOutcome } from './share';

export type ActionStatus =
  | { kind: 'idle' }
  /** Waiting for the share sheet. `since` (ms): some browsers never say that it closed. */
  | { kind: 'sharing'; since: number }
  /** `brief`: goes away by itself. `edited`: warns about edits, so goes away with them. */
  | { kind: 'message'; text: string; brief: boolean; edited?: boolean }
  /** The text itself, ready to copy by hand. `button`: what opened it. */
  | { kind: 'manual'; reason: 'blocked' | 'busy'; text: string; button: 'copy' | 'share' };

export const IDLE: ActionStatus = { kind: 'idle' };

/** One press of a button. `text`: what is being copied or shared. */
export interface Attempt {
  button: 'copy' | 'print' | 'share';
  plan: Plan;
  text: string;
}

/** How an attempt's plan relates to the page when it ends. */
export type Standing =
  /** On screen, and it matches the form. */
  | 'current'
  /** On screen, but the form was edited since. */
  | 'outdated'
  /** No longer on screen: another plan was calculated meanwhile. */
  | 'replaced';

/** A second press within this time (ms) is a double click, not another try. */
export const REPEAT_PRESS = 1000;

const NOT_INCLUDED = 'Your latest changes aren’t included.';

export function afterAttempt(
  now: ActionStatus,
  { button, plan, text }: Attempt,
  outcome: ShareOutcome | 'printed',
  standing: Standing,
): ActionStatus {
  const forGuests = `for ${num(plan.inputs.guests)} ${plural(plan.inputs.guests, 'guest')}`;
  const outdated = (done: string): ActionStatus => ({
    kind: 'message',
    text: `${done} ${forGuests}. ${NOT_INCLUDED}`,
    brief: false,
    edited: standing === 'outdated',
  });
  const current = standing === 'current';

  switch (outcome) {
    case 'copied':
      if (!current) return outdated(button === 'copy' ? 'Copied the list' : 'Copied the link to the plan');
      return {
        kind: 'message',
        text: button === 'copy' ? 'Shopping list copied!' : 'Shareable link copied!',
        brief: true,
      };
    case 'shared':
      return current ? doneSharing(now) : outdated('Shared the plan');
    case 'printed':
      return current ? now : outdated('The printout is the plan');
    case 'cancelled':
      return doneSharing(now);
    case 'blocked':
    case 'busy': {
      const label = button === 'copy' ? 'Copy list' : 'Share';
      // Never show an earlier plan's text under the one on screen now.
      return standing === 'replaced'
        ? { kind: 'message', text: `That was the earlier plan. Press ${label} again.`, brief: false }
        : { kind: 'manual', reason: outcome, text, button: button === 'copy' ? 'copy' : 'share' };
    }
  }
}

/** The sheet closed: clear what sharing put here, and nothing else. */
function doneSharing(now: ActionStatus): ActionStatus {
  return now.kind === 'sharing' || (now.kind === 'manual' && now.reason === 'busy') ? IDLE : now;
}
