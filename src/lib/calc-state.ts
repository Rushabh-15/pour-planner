/**
 * The calculator's lifecycle: every state it can be in, and every way it can
 * move between them. Pure — no DOM — so it can be read and tested on its own.
 *
 *   empty ──calculated──▶ shown ──edited──▶ stale ──calculated──▶ shown
 *   any ──rejected──▶ rejected        (keeps the earlier plan, if there was one)
 *   rejected ──edited, now valid──▶ stale, or empty without an earlier plan
 *   any ──crashed───▶ crashed         (same; only the next calculated clears it)
 *
 * The island (src/scripts/calculator.ts) sends events through transition() and
 * paints whatever viewOf() says. Nothing else decides what is on screen.
 */

import type { CalcResult, CalculatorInputs } from './types';

/** A result together with the exact inputs that produced it. */
export interface Plan {
  inputs: CalculatorInputs;
  result: CalcResult;
}

export type CalcState =
  /** Nothing calculated yet. */
  | { status: 'empty' }
  /** The plan on screen matches the form. */
  | { status: 'shown'; plan: Plan }
  /** The form was edited after this plan was calculated. */
  | { status: 'stale'; plan: Plan }
  /** Calculate was pressed with unusable input. */
  | { status: 'rejected'; previous: Plan | null }
  /** Something threw; the crash panel is up. `rejected`: unusable input since then. */
  | { status: 'crashed'; previous: Plan | null; rejected: boolean };

export type CalcEvent =
  /** `valid`: the form could be calculated as it now stands. */
  | { type: 'edited'; valid: boolean }
  | { type: 'calculated'; plan: Plan }
  | { type: 'rejected' }
  | { type: 'crashed' };

/** The essential a set of inputs is missing, or null when it can be calculated. */
export function missingEssential(inputs: CalculatorInputs): 'guests' | 'hours' | null {
  // `!(n > 0)` rather than `n <= 0`: a blank field reads as NaN, which must fail too.
  if (!(inputs.guests > 0)) return 'guests';
  if (!(inputs.hours > 0)) return 'hours';
  return null;
}

export const EMPTY: CalcState = { status: 'empty' };

/** The plan on screen, whatever state it is in (null when there is none). */
export function planOf(state: CalcState): Plan | null {
  switch (state.status) {
    case 'empty':
      return null;
    case 'shown':
    case 'stale':
      return state.plan;
    case 'rejected':
    case 'crashed':
      return state.previous;
  }
}

/** Next state. Returns the same object when the event changes nothing. */
export function transition(state: CalcState, event: CalcEvent): CalcState {
  switch (event.type) {
    case 'edited':
      if (state.status === 'shown') return { status: 'stale', plan: state.plan };
      if (state.status === 'rejected' && event.valid) {
        return state.previous ? { status: 'stale', plan: state.previous } : EMPTY;
      }
      if (state.status === 'crashed' && state.rejected && event.valid) {
        return { ...state, rejected: false };
      }
      return state;
    case 'calculated':
      return { status: 'shown', plan: event.plan };
    case 'rejected':
      return state.status === 'crashed'
        ? { ...state, rejected: true }
        : { status: 'rejected', previous: planOf(state) };
    case 'crashed':
      return state.status === 'crashed'
        ? state
        : { status: 'crashed', previous: planOf(state), rejected: false };
  }
}

/** Everything on screen that depends on the lifecycle. */
export interface CalcView {
  plan: Plan | null;
  /** Whether the plan on screen can be trusted to match the form. */
  result: 'none' | 'current' | 'outdated';
  button: 'Calculate' | 'Recalculate';
  cue: { kind: 'stale' | 'error'; text: string } | null;
  crashed: boolean;
}

const STALE_TEXT = 'Inputs changed — recalculate to update your list.';
const REJECTED_TEXT = 'Enter at least 1 guest and a duration to calculate.';
const OUTDATED_TEXT = 'The list below is out of date.';

export function viewOf(state: CalcState): CalcView {
  const plan = planOf(state);
  const outdated = plan !== null && state.status !== 'shown';
  const view: CalcView = {
    plan,
    result: plan === null ? 'none' : outdated ? 'outdated' : 'current',
    button: outdated ? 'Recalculate' : 'Calculate',
    cue: null,
    crashed: state.status === 'crashed',
  };
  if (state.status === 'stale') view.cue = { kind: 'stale', text: STALE_TEXT };
  if (state.status === 'rejected' || (state.status === 'crashed' && state.rejected)) {
    view.cue = { kind: 'error', text: outdated ? `${REJECTED_TEXT} ${OUTDATED_TEXT}` : REJECTED_TEXT };
  }
  return view;
}
