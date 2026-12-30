/**
 * The calculator's lifecycle: every state it can be in, and every way it can
 * move between them. Pure — no DOM — so it can be read and tested on its own.
 *
 *   loading ──started──▶ empty
 *   loading ──failed───▶ failed       (final: only a reload gets out)
 *   empty ──calculated──▶ shown ──edited──▶ stale ──calculated──▶ shown
 *   any ──rejected──▶ rejected        (keeps the earlier plan, if there was one)
 *   rejected ──edited, now valid──▶ stale, or empty without an earlier plan
 *            ──edited, still not──▶ rejected, with what is missing now
 *   any ──crashed───▶ crashed         (same; only the next calculated clears it)
 *
 * The island (src/scripts/calculator.ts) sends events through transition() and
 * paints whatever viewOf() says. Nothing else decides what is on screen, except
 * before the island has started: `loading` and `failed` belong to the inline script
 * in Calculator.astro, which has to work when the island doesn't. It can't import
 * this file, so the page is built with LOADING, FAILED and LOADING_TEXT written in.
 */

import type { CalcResult, CalculatorInputs } from './types';

/** A result together with the exact inputs that produced it. */
export interface Plan {
  inputs: CalculatorInputs;
  result: CalcResult;
}

/** The essentials a plan can't be calculated without. Also the value of data-missing. */
export type Missing = 'guests' | 'hours' | 'guests hours';

export type CalcState =
  /** The page is up but the island isn't yet. Calculate is remembered, not run. */
  | { status: 'loading' }
  /** The island never started: its script didn't arrive, or threw while starting. */
  | { status: 'failed' }
  /** Nothing calculated yet. */
  | { status: 'empty' }
  /** The plan on screen matches the form. */
  | { status: 'shown'; plan: Plan }
  /** The form was edited after this plan was calculated. */
  | { status: 'stale'; plan: Plan }
  /** Calculate was pressed with unusable input. */
  | { status: 'rejected'; previous: Plan | null; missing: Missing }
  /** Something threw; the crash panel is up. `missing`: Calculate was also rejected since. */
  | { status: 'crashed'; previous: Plan | null; missing: Missing | null };

export type CalcEvent =
  /** The island is ready for the user. */
  | { type: 'started' }
  | { type: 'failed' }
  /** `valid`: the form could be calculated as it now stands. */
  | { type: 'edited'; valid: true }
  | { type: 'edited'; valid: false; missing: Missing }
  | { type: 'calculated'; plan: Plan }
  | { type: 'rejected'; missing: Missing }
  | { type: 'crashed' };

/** What a set of inputs is missing, or null when it can be calculated. */
export function missingEssential(inputs: CalculatorInputs): Missing | null {
  // `n > 0` rather than `n <= 0`: a blank field reads as NaN, which must fail too.
  const guests = inputs.guests > 0;
  const hours = inputs.hours > 0;
  if (guests && hours) return null;
  return guests ? 'hours' : hours ? 'guests' : 'guests hours';
}

export const LOADING: CalcState = { status: 'loading' };
export const FAILED: CalcState = { status: 'failed' };
export const EMPTY: CalcState = { status: 'empty' };

/** The plan on screen, whatever state it is in (null when there is none). */
export function planOf(state: CalcState): Plan | null {
  switch (state.status) {
    case 'loading':
    case 'failed':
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
  if (state.status === 'failed') return state;
  switch (event.type) {
    case 'started':
      return state.status === 'loading' ? EMPTY : state;
    case 'failed':
      return state.status === 'loading' ? FAILED : state;
    case 'edited':
      if (state.status === 'shown') return { status: 'stale', plan: state.plan };
      if (state.status === 'rejected') {
        if (!event.valid) {
          return event.missing === state.missing ? state : { ...state, missing: event.missing };
        }
        return state.previous ? { status: 'stale', plan: state.previous } : EMPTY;
      }
      if (state.status === 'crashed' && state.missing !== null) {
        return { ...state, missing: event.valid ? null : event.missing };
      }
      return state;
    case 'calculated':
      return { status: 'shown', plan: event.plan };
    case 'rejected':
      return state.status === 'crashed'
        ? { ...state, missing: event.missing }
        : { status: 'rejected', previous: planOf(state), missing: event.missing };
    case 'crashed':
      return state.status === 'crashed'
        ? state
        : { status: 'crashed', previous: planOf(state), missing: null };
  }
}

/** Everything on screen that depends on the lifecycle. */
export interface CalcView {
  plan: Plan | null;
  /** Whether the plan on screen can be trusted to match the form. */
  result: 'none' | 'current' | 'outdated';
  button: 'Calculate' | 'Recalculate';
  cue: { kind: 'stale' | 'error'; text: string } | null;
  /** The fields to mark invalid. */
  missing: Missing | null;
  crashed: boolean;
}

/** Shown by the inline script while `loading`: after a while, or as soon as Calculate is pressed. */
export const LOADING_TEXT = {
  waiting: 'Still loading the calculator. Anything you enter is kept.',
  queued: 'Still loading. Your list will appear as soon as the calculator is ready.',
};
const STALE_TEXT = 'Inputs changed — recalculate to update your list.';
const REJECTED_TEXT: Record<Missing, string> = {
  guests: 'Enter at least 1 guest to calculate.',
  hours: 'Enter a duration of more than 0 hours to calculate.',
  'guests hours': 'Enter at least 1 guest and a duration to calculate.',
};
const OUTDATED_TEXT = 'The list below is out of date.';

export function viewOf(state: CalcState): CalcView {
  const plan = planOf(state);
  const outdated = plan !== null && state.status !== 'shown';
  const view: CalcView = {
    plan,
    result: plan === null ? 'none' : outdated ? 'outdated' : 'current',
    button: outdated ? 'Recalculate' : 'Calculate',
    cue: null,
    missing: state.status === 'rejected' || state.status === 'crashed' ? state.missing : null,
    crashed: state.status === 'crashed',
  };
  if (state.status === 'stale') view.cue = { kind: 'stale', text: STALE_TEXT };
  if (view.missing !== null) {
    const text = REJECTED_TEXT[view.missing];
    view.cue = { kind: 'error', text: outdated ? `${text} ${OUTDATED_TEXT}` : text };
  }
  return view;
}
