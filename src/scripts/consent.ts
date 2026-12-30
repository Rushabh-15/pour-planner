/**
 * The consent banner and the footer's "Cookie settings". One answer drives
 * everything: apply() makes Analytics and the banner match it.
 */

import { startAnalytics, stopAnalytics } from '../lib/analytics';
import { CONSENT_KEY, readConsent, saveConsent } from '../lib/consent';
import type { Consent } from '../lib/consent';

const banner = document.getElementById('consent')!;
const note = document.getElementById('consent-note')!;
const announce = document.getElementById('consent-announce')!;

/** Said once an answer holds, and shown when the settings are reopened. */
const STATUS: Record<Consent, string> = {
  unset: '',
  allowed: 'Analytics is on.',
  denied: 'Analytics is off.',
};

let consent = readConsent();
let opener: HTMLElement | null = null; // what opened the settings, to return to

function apply() {
  if (consent === 'allowed') startAnalytics();
  else stopAnalytics();
}

function showNote(text: string) {
  note.textContent = text;
  note.hidden = text === '';
}

function close() {
  const hadFocus = banner.contains(document.activeElement);
  banner.hidden = true;
  // Don't drop keyboard and screen reader users at the top of the document.
  if (opener) opener.focus();
  else if (hadFocus) document.getElementById('main')?.focus({ preventScroll: true });
  opener = null;
}

function answer(choice: 'allowed' | 'denied') {
  consent = saveConsent(choice);
  apply();
  announce.textContent = STATUS[consent];
  if (consent === choice) close();
  else {
    const problem = 'Your browser can’t store this choice, so Analytics stays off.';
    showNote(problem);
    announce.textContent = problem;
  }
}

banner.onclick = null; // the inline stand-in from ConsentBanner.astro
banner.addEventListener('click', (event) => {
  const choice = (event.target as HTMLElement).dataset.consent;
  if (choice === 'allowed' || choice === 'denied') answer(choice);
});

document.getElementById('cookie-settings')?.addEventListener('click', (event) => {
  opener = event.currentTarget as HTMLElement;
  showNote(STATUS[consent]);
  banner.hidden = false;
  banner.focus();
  banner.scrollIntoView({ block: 'center' });
});

/** Answered on another page or tab: follow it here too. */
function follow() {
  consent = readConsent();
  apply();
  banner.hidden = consent !== 'unset';
}
window.addEventListener('storage', (event) => {
  if (event.key === CONSENT_KEY || event.key === null) follow();
});
// Back can bring this page back from memory, just as it was before the answer.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) follow();
});

apply();
const early = banner.dataset.early;
if (early === 'allowed' || early === 'denied') answer(early);
