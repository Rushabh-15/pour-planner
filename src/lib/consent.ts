/**
 * The visitor's answer to "Can we count your visit?". Pure storage logic: what
 * the answer switches on or off lives in analytics.ts, the banner in
 * scripts/consent.ts.
 */

export type Consent =
  /** Not asked yet, or not answered. Analytics stays off. */
  | 'unset'
  | 'allowed'
  | 'denied';

/** The one thing this site keeps in localStorage. */
export const CONSENT_KEY = 'analytics-consent';

export function readConsent(): Consent {
  try {
    const saved = localStorage.getItem(CONSENT_KEY);
    return saved === 'allowed' || saved === 'denied' ? saved : 'unset';
  } catch {
    return 'unset';
  }
}

/** Save an answer and return the one that now holds: a yes we can't store is a no. */
export function saveConsent(answer: 'allowed' | 'denied'): Consent {
  try {
    localStorage.setItem(CONSENT_KEY, answer);
    if (localStorage.getItem(CONSENT_KEY) === answer) return answer;
  } catch {
    /* blocked or full */
  }
  return 'denied';
}
