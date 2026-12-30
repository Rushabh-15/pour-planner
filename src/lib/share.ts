/**
 * Copying and sharing. Each attempt ends in exactly one named outcome, so the
 * island never has to guess what happened from a boolean or a caught error.
 */

import { SITE_NAME } from '../config/site.config.mjs';

export type ShareOutcome =
  /** Handed to the system share sheet. */
  | 'shared'
  /** The user closed the share sheet: do nothing more. */
  | 'cancelled'
  /** A share sheet is still open, or the browser believes so. */
  | 'busy'
  /** On the clipboard. */
  | 'copied'
  /** Neither was possible. */
  | 'blocked';

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Offer a link through the system share sheet, else copy it. */
export async function shareLink(url: string): Promise<ShareOutcome> {
  if (navigator.share) {
    try {
      await navigator.share({ title: SITE_NAME, text: 'My party shopping list', url });
      return 'shared';
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'AbortError') return 'cancelled';
      if (name === 'InvalidStateError') return 'busy';
      /* the sheet isn't usable here — fall back to clipboard */
    }
  }
  return (await copyText(url)) ? 'copied' : 'blocked';
}
