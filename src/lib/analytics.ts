/**
 * Google Analytics, switched on and off as one thing.
 *
 * gtag.js runs inside a hidden same-origin frame (pages/analytics-frame.astro),
 * never in the page itself. gtag.js reads the address it runs at, and this site
 * keeps the visitor's plan in the address. The frame's own address has no plan,
 * so there is none to read, and removing the frame removes Google's code.
 */

import { GA_ID } from '../config/analytics.config';
import { SITE_URL } from '../config/site.config.mjs';

/** What the page tells the frame, and all it tells it. */
export interface Visit {
  page_location: string;
  page_referrer: string;
  page_title: string;
}

/** This page view, minus every query parameter except campaign tags. */
export function describeVisit(address: string, referrer: string, title: string): Visit {
  const { origin, pathname, searchParams } = new URL(address);
  const tags = new URLSearchParams(
    [...searchParams].filter(([key]) => key.startsWith('utm_')),
  ).toString();
  return {
    page_location: origin + pathname + (tags && `?${tags}`),
    page_referrer: referrer.replace(/[?#].*$/, ''),
    page_title: title,
  };
}

/**
 * The address this page was opened at. Read now because the calculator is about
 * to replace it with the plan, campaign tags and all, and a yes can come later.
 */
const openedAt = location.href;

let frame: HTMLIFrameElement | null = null;

/** Count this visit. Does nothing anywhere but the live site. */
export function startAnalytics() {
  if (frame || !GA_ID || location.origin !== SITE_URL) return;
  frame = document.createElement('iframe');
  frame.src = '/analytics-frame/';
  frame.title = 'Google Analytics';
  // Out of sight, but not `hidden`: without a size, gtag.js takes the frame for a
  // page that has been scrolled to the end, and reports that.
  frame.className = 'sr-only';
  frame.ariaHidden = 'true';
  frame.tabIndex = -1;
  frame.referrerPolicy = 'no-referrer'; // this page's address holds the plan
  frame.dataset.visit = JSON.stringify(
    describeVisit(openedAt, document.referrer, document.title),
  );
  document.body.append(frame);
}

/** Stop at once and leave nothing behind, including cookies from earlier versions. */
export function stopAnalytics() {
  if (frame) {
    // gtag.js holds events back and sends them as its page closes. Cut it off first.
    const inside = frame.contentDocument;
    const cutOff = inside?.createElement('meta');
    if (inside && cutOff) {
      cutOff.httpEquiv = 'Content-Security-Policy';
      cutOff.content = "default-src 'none'";
      inside.head?.append(cutOff);
    }
    frame.remove();
    frame = null;
  }
  const names = document.cookie.split('; ').map((c) => c.split('=')[0]);
  const host = location.hostname.split('.');
  // A cookie is only deleted by naming the domain it was set on, so try each.
  const domains = ['', ...host.map((_, i) => `; domain=${host.slice(i).join('.')}`)];
  for (const name of names.filter((n) => /^_ga(_|$)/.test(n))) {
    for (const domain of domains) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }
}
