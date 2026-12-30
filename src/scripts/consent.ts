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
const settings = document.getElementById('cookie-settings')!;

/** Said once an answer holds, and shown when the settings are reopened. */
const STATUS: Record<Consent, string> = {
  unset: '',
  allowed: 'Analytics is on.',
  denied: 'Analytics is off.',
};

let consent = readConsent();
let opener: HTMLElement | null = null; // what opened the settings, to return to
/** "No thanks" holds for this page only: an earlier "Allow" is stuck in storage. */
let unsavedNo = false;
const UNSAVED_NO =
  'Your browser couldn’t save this choice. Analytics is off on this page, but it may be on again on the next one.';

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
  unsavedNo = consent === 'denied' && readConsent() === 'allowed';
  apply();
  announce.textContent = STATUS[consent];
  if (consent === choice && !unsavedNo) close();
  else {
    const problem = unsavedNo
      ? UNSAVED_NO
      : 'Your browser can’t store this choice, so Analytics stays off.';
    showNote(problem);
    announce.textContent = problem;
  }
}

banner.addEventListener('click', (event) => {
  const choice = (event.target as HTMLElement).dataset.consent;
  if (choice === 'allowed' || choice === 'denied') answer(choice);
});

settings.addEventListener('click', () => {
  opener = settings;
  showNote(unsavedNo ? UNSAVED_NO : STATUS[consent]);
  banner.hidden = false;
  banner.focus();
  banner.scrollIntoView({ block: 'center' });
});

/** Answered on another page or tab: follow it here too. */
function follow() {
  consent = readConsent();
  unsavedNo = false;
  apply();
  showNote(STATUS[consent]);
  if (announce.textContent) announce.textContent = STATUS[consent];
  if (consent === 'unset') banner.hidden = false;
  else {
    // Focus only has to go somewhere if it is in the banner that closes.
    if (!banner.contains(document.activeElement)) opener = null;
    close();
  }
}
window.addEventListener('storage', (event) => {
  if (event.key === CONSENT_KEY || event.key === null) follow();
});
// Back can bring this page back from memory, just as it was before the answer.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && !(unsavedNo && readConsent() === 'allowed')) follow();
});

apply();
// Everything above worked, so the buttons do too: show them. See ConsentBanner.astro.
for (const el of [banner, settings]) el.classList.remove('invisible');
