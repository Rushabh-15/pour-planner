/**
 * Proves what Google Analytics is told, and that it is told nothing without
 * consent. Opens the built site at its real address (served from dist/, nothing
 * is fetched from the live site), runs the REAL gtag.js, captures every request
 * that would leave the site, and lets none through.
 *
 *   npm run build && npm run test:analytics        (add --show to print each hit)
 *
 * Needs a network connection once, to download gtag.js. It is downloaded fresh on
 * purpose: Google builds this property's settings into it, so a change in the
 * Analytics admin that starts leaking plan data fails here.
 */
import { readFileSync } from 'node:fs';
import { SITE_URL } from '../src/config/site.config.mjs';
import { checker, distFile, launchChrome, serveDist, wait } from './lib/browser.mjs';

const ok = checker();
const show = process.argv.includes('--show');
const GA_ID = readFileSync(new URL('../src/config/analytics.config.ts', import.meta.url), 'utf-8').match(/G-[A-Z0-9]{6,}/)[0];
const gtagJs = Buffer.from(
  await (await fetch(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`)).arrayBuffer(),
).toString('base64');

// A plan whose values can't be mistaken for anything else in a request.
const PLAN = 'm=c&g=98765&h=13.5&e=gameday&i=h&b=61&w=27&s=12&n=4321&c=1&sn=Zanzibar';
const TAGS = 'utm_source=news&utm_campaign=june';
const PLAN_VALUES = /98765|98,765|13\.5|4321|Zanzibar|gameday/;
const PLAN_QUERY = /[?&](m|g|h|e|i|b|w|s|n|c|sn)=/;
// Google's own random or fixed identifiers: digits in these mean nothing.
const IDS = new Set(['cid', 'sid', '_p', 'gtm', 'tag_exp', 'z', 'ecid', 'gcs', 'gcd', 'tfd', '_et', 'uaw', 'ul', 'sr', 'uafvl']);
const SETTLE = 6500; // gtag holds events for up to 5s to batch them

const localhost = await serveDist();
const chrome = await launchChrome();

/** One visitor to the live address. `gtag`: ms until gtag.js arrives, or 'blocked'. `lost`: a script of ours that doesn't arrive. */
async function visitor({ gtag = 0, beforeLoad = '', lost = null } = {}) {
  const page = await chrome.newPage(`const $ = (id) => document.getElementById(id);
    const set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };
    const choose = (answer) => document.querySelector('[data-consent="' + answer + '"]').click();
    const frame = () => document.querySelector('iframe');
    const calculate = () => { set('guests', '98765'); set('hours', '13.5'); set('nonDrinkers', '4321'); $('calc-btn').click(); };`);
  const requests = [];
  page.onEvent((method, params) => {
    if (method !== 'Fetch.requestPaused') return;
    const { requestId, request } = params;
    const answer = (code, body = '', type = 'text/plain') =>
      page.cdp('Fetch.fulfillRequest', { requestId, responseCode: code, body, responseHeaders: [{ name: 'content-type', value: type }] }).catch(() => {});
    if (request.url.startsWith(localhost.base)) return page.cdp('Fetch.continueRequest', { requestId }).catch(() => {});
    if (request.url.startsWith(`${SITE_URL}/`)) {
      const file = lost?.test(request.url) ? null : distFile(request.url);
      return file ? answer(200, file.body.toString('base64'), file.type) : answer(404);
    }
    requests.push(request);
    if (request.url.includes('/gtag/js') && gtag !== 'blocked') return wait(gtag).then(() => answer(200, gtagJs, 'text/javascript'));
    // Answer hits as Google would; otherwise gtag retries them another way.
    if (request.url.includes('/collect')) return answer(204);
    return page.cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  });
  await page.cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  if (beforeLoad) await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: beforeLoad });

  /** Every event sent, one entry each (a request can carry a batch in its body). */
  const events = () => requests.filter((r) => r.url.includes('/collect')).flatMap((r) => {
    const shared = Object.fromEntries(new URL(r.url).searchParams);
    const lines = (r.postData ?? '').split(/\r?\n/).filter(Boolean);
    return (lines.length ? lines : ['']).map((line) => ({ ...shared, ...Object.fromEntries(new URLSearchParams(line)) }));
  });
  return {
    ...page,
    requests,
    events,
    views: () => events().filter((e) => e.en === 'page_view').map((e) => ({ at: e.dl?.replace(SITE_URL, ''), from: e.dr?.replace(SITE_URL, ''), title: e.dt })),
    async go(path, origin = SITE_URL) {
      await page.cdp('Page.navigate', { url: origin + path });
      await page.until(`location.origin === '${origin}' && document.readyState === 'complete' && $('consent-announce')`, path);
    },
    async follow(href) {
      await page.evaluate(`document.querySelector('footer a[href="${href}"]').click()`);
      await page.until(`location.pathname === '${href}' && document.readyState === 'complete'`, href);
    },
    address: () => page.evaluate('return location.pathname + location.search'),
    /** Everything kept in the browser: cookies as [name, days], then storage keys. */
    async stored() {
      const { cookies } = await page.cdp('Network.getCookies', { urls: [SITE_URL] });
      const other = await page.evaluate(`try { return [...Object.keys(localStorage), ...Object.keys(sessionStorage)] } catch { return [] }`);
      return { cookies: cookies.map((c) => [c.name, Math.round((c.expires - Date.now() / 1000) / 86400)]), other };
    },
  };
}

/** Anything in the captured requests that gives away part of a plan. */
function leaks(v) {
  const found = [];
  for (const r of v.requests) {
    const referer = Object.entries(r.headers).find(([k]) => k.toLowerCase() === 'referer')?.[1] ?? '';
    if (PLAN_QUERY.test(referer) || PLAN_VALUES.test(referer)) found.push(`Referer header: ${referer}`);
    if (!r.url.includes('/collect') && (PLAN_VALUES.test(decodeURIComponent(r.url)) || PLAN_VALUES.test(r.postData ?? ''))) found.push(r.url);
  }
  for (const e of v.events()) {
    if (e.en === 'view_search_results') found.push(`site search: ${e['ep.search_term']}`);
    for (const [key, value] of Object.entries(e)) {
      if (!IDS.has(key) && (PLAN_QUERY.test(value) || PLAN_VALUES.test(value))) found.push(`${e.en} ${key} = ${value}`);
    }
  }
  return found;
}

function report(name, v) {
  console.log(`\n${name}`);
  if (!show) return;
  for (const e of v.events()) {
    const extra = Object.entries(e).filter(([k]) => k.startsWith('ep')).map(([k, x]) => `${k}=${x}`).join(' ');
    console.log(`    ${e.en}  dl=${e.dl}  dr=${e.dr}  ${extra}`);
  }
  for (const r of v.requests) if (!r.url.includes('/collect')) console.log('    other request:', r.url.slice(0, 110));
}
const noLeak = (v) => {
  const found = leaks(v);
  ok(found.length === 0, `no plan data in any request${found.length ? ` — LEAKED:\n      ${[...new Set(found)].join('\n      ')}` : ''}`);
};
const silent = (v, { cookies }, when) => {
  ok(v.requests.length === 0, `${when}: no request to anyone but this site (got ${v.requests.length})`);
  ok(cookies.length === 0, `${when}: no cookies (got ${cookies.map(([n]) => n).join() || 'none'})`);
};

async function unanswered() {
  const v = await visitor();
  // Left behind by the version of this site that didn't ask, one per way they were set.
  const parent = new URL(SITE_URL).hostname.split('.').slice(1).join('.');
  await v.cdp('Network.setCookie', { url: SITE_URL, name: '_ga', value: 'GA1.1.1.1', domain: `.${parent}`, expires: Date.now() / 1000 + 9e6 });
  await v.cdp('Network.setCookie', { url: SITE_URL, name: `_ga_${GA_ID.slice(2)}`, value: 'GS2', expires: Date.now() / 1000 + 9e6 });
  await v.go(`/?${PLAN}&${TAGS}`);
  const address = await v.address();
  const shown = await v.evaluate(`return !$('consent').hidden && $('out-total').textContent !== ''`);
  await v.evaluate('calculate()');
  await wait(500);
  await v.follow('/about/');
  const again = await v.evaluate(`return !$('consent').hidden`);
  await wait(1500);
  const stored = await v.stored();
  return () => {
    report('Never answered: shared link → Calculate → About', v);
    ok(address === `/?${PLAN}`, 'the plan is in the address bar straight away');
    ok(shown, 'the banner and the plan both show');
    ok(again, 'the banner is still there on the next page');
    silent(v, stored, 'before an answer');
    ok(stored.other.length === 0, 'nothing else is stored either');
  };
}

async function noThanks() {
  const v = await visitor();
  await v.go(`/?${PLAN}`);
  await v.evaluate(`choose('denied')`);
  const hidden = await v.evaluate(`return $('consent').hidden`);
  await v.evaluate('calculate()');
  await v.follow('/privacy/');
  const remembered = await v.evaluate(`return $('consent').hidden`);
  await wait(1500);
  const stored = await v.stored();
  return () => {
    report('No thanks: shared link → Calculate → Privacy', v);
    ok(hidden && remembered, 'the banner closes, and stays closed on the next page');
    silent(v, stored, 'after No thanks');
    ok(stored.other.join() === 'analytics-consent', 'only the answer itself is stored');
  };
}

async function allowWithPlan(gtag, label) {
  const v = await visitor({ gtag });
  await v.go(`/?${PLAN}&${TAGS}`);
  await v.evaluate(`choose('allowed')`);
  await wait(300);
  const address = await v.address();
  await v.evaluate('calculate()');
  await wait(500);
  await v.evaluate(`document.querySelector('.skip-link').click(); window.scrollTo(0, 5000); set('hours', '12'); $('calc-btn').click()`);
  await wait(gtag + SETTLE);
  const views = v.views();
  const stored = await v.stored();
  return () => {
    report(`Allow while a plan is in the address, ${label} → Calculate twice, scroll, follow an in-page link`, v);
    ok(address === `/?${PLAN}`, 'the address bar holds the plan the whole time');
    ok(views.length === 1, `one page view (got ${views.length})`);
    ok(views[0]?.at === `/?${TAGS}` && /^Pour Planner/.test(views[0].title), `it reports the page and campaign tags (${views[0]?.at})`);
    const names = stored.cookies.map(([name]) => name).sort().join();
    // The privacy page lists these by name; update it if this ever changes.
    ok(v.events().every((e) => e.en === 'page_view'), `the page view is all that is sent (got ${v.events().map((e) => e.en).join()})`);
    ok(names === `_ga,_ga_${GA_ID.slice(2)}`, `it sets exactly two cookies (got ${names})`);
    ok(stored.other.join() === 'analytics-consent', 'and stores nothing else');
    noLeak(v);
  };
}

async function returning() {
  const v = await visitor();
  await v.go('/about/');
  await v.evaluate(`choose('allowed')`);
  await wait(1000);
  await v.go(`/?${PLAN}`);
  const address = await v.address();
  const asked = await v.evaluate(`return !$('consent').hidden`);
  await wait(1500);
  await v.follow('/contact/');
  await wait(1500);
  await v.evaluate('history.back()');
  await v.until(`location.pathname === '/'`, 'Back');
  await wait(SETTLE);
  const back = await v.address();
  return () => {
    report('Allowed earlier: shared link → Contact → Back', v);
    ok(!asked, 'not asked again');
    ok(address === `/?${PLAN}` && back === `/?${PLAN}`, 'the plan is in the address bar straight away, and after Back');
    const pages = v.views().map((x) => `${x.from || '-'}>${x.at}`).slice(0, 3).join(' ');
    ok(pages === '->/about/ ->/ />/contact/', `one page view per page, each with a clean address and referrer (${pages})`);
    ok(v.views().every((x) => !x.at.includes('analytics-frame')), 'the frame never reports itself');
    noLeak(v);
  };
}

async function changeOfMind() {
  const v = await visitor();
  await v.go(`/?${PLAN}`);
  await v.evaluate(`choose('allowed')`);
  await wait(2500);
  const before = await v.stored();
  await v.evaluate(`$('cookie-settings').click()`);
  const reopened = await v.evaluate(`return !$('consent').hidden && $('consent-note').textContent`);
  const sent = v.requests.length;
  await v.evaluate(`choose('denied')`);
  const after = await v.evaluate(`return [frame() === null, $('consent').hidden, document.activeElement.id].join()`);
  await v.evaluate('calculate()');
  await wait(SETTLE);
  await v.follow('/about/');
  await wait(1500);
  const stored = await v.stored();
  const silentAfter = v.requests.length === sent;
  const late = v.requests.slice(sent).map((r) => `${r.url.slice(0, 60)} ${/en=\w+/.exec(r.url + r.postData)}`).join(' | ') || 'none';
  await v.evaluate(`$('cookie-settings').click(); choose('allowed')`);
  await wait(1500);
  const resumed = v.requests.length > sent;
  return () => {
    report('Allow → Cookie settings → No thanks → About → Cookie settings → Allow', v);
    ok(before.cookies.length === 2, 'Analytics was running');
    ok(reopened === 'Analytics is on.', 'Cookie settings reopens the banner and says where things stand');
    ok(after === 'true,true,cookie-settings', 'No thanks removes Google’s code, closes the banner and returns focus');
    ok(silentAfter, `nothing more is sent: not then, not on leaving, not on the next page (got ${late})`);
    ok(stored.cookies.length === 0, `its cookies are gone (got ${stored.cookies.map(([n]) => n).join() || 'none'})`);
    ok(resumed, 'and it can be allowed again');
    noLeak(v);
  };
}

async function changeElsewhere() {
  const v = await visitor();
  await v.go('/');
  await v.evaluate(`choose('allowed')`);
  await wait(1500);
  await v.follow('/about/');
  await wait(1500);
  await v.evaluate(`$('cookie-settings').click(); choose('denied')`);
  const sent = v.requests.length;
  await v.evaluate(`history.back()`);
  await v.until(`location.pathname === '/' && document.readyState === 'complete'`, 'Back');
  // Headless Chrome may reload instead of restoring from memory, so also act that out.
  await v.evaluate(`localStorage.setItem('analytics-consent', 'allowed'); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`);
  const on = await v.evaluate('return frame() !== null');
  const sentWhileOn = v.requests.length;
  await v.evaluate(`localStorage.setItem('analytics-consent', 'denied'); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`);
  const off = await v.evaluate('return frame() === null');
  await v.evaluate(`localStorage.setItem('analytics-consent', 'allowed'); dispatchEvent(new StorageEvent('storage', { key: 'analytics-consent' }))`);
  await wait(300);
  await v.evaluate(`localStorage.setItem('analytics-consent', 'denied'); dispatchEvent(new StorageEvent('storage', { key: 'analytics-consent' }))`);
  const offAgain = await v.evaluate('return frame() === null');
  await wait(500);
  const stored = await v.stored();
  return () => {
    report('Answer changed on another page or tab', v);
    ok(sent === sentWhileOn, 'No thanks on one page holds after Back to an earlier one');
    ok(on && off && offAgain, 'a page brought back from memory, or open in another tab, follows the latest answer');
    ok(stored.cookies.length === 0, 'and no cookies are left');
  };
}

async function cannotStore() {
  const v = await visitor({ beforeLoad: `Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };` });
  const w = await visitor({ beforeLoad: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });` });
  const results = [];
  for (const x of [v, w]) {
    await x.go('/');
    await x.evaluate(`choose('allowed')`);
    await wait(1200);
    results.push([await x.evaluate(`return $('consent-note').textContent`), await x.stored()]);
  }
  return () => {
    report('Allow, but the browser can’t store the answer', v);
    ok(results.every(([text]) => /stays off/.test(text)), 'the visitor is told Analytics stays off');
    silent(v, results[0][1], 'storage full');
    silent(w, results[1][1], 'storage blocked');
  };
}

async function noThanksNotSaved() {
  const broken = (...names) => names.map((name) => `Storage.prototype.${name} = () => { throw new DOMException('no', 'QuotaExceededError'); };`).join('');
  const results = [];
  for (const breaks of [broken('setItem'), broken('setItem', 'removeItem')]) {
    const v = await visitor();
    await v.go('/');
    await v.evaluate(`choose('allowed')`);
    for (let i = 0; i < 200 && !v.views().length; i++) await wait(50); // sent, however busy the machine is
    const before = v.requests.length;
    await v.evaluate(`${breaks} $('cookie-settings').click(); choose('denied')`);
    const look = `return { on: frame() !== null, open: !$('consent').hidden, note: $('consent-note').textContent, said: $('consent-announce').textContent, saved: localStorage.getItem('analytics-consent') }`;
    const after = await v.evaluate(look);
    // Leaving and coming Back to this same page, kept in memory.
    await v.evaluate(`dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`);
    const back = await v.evaluate(look);
    await wait(500);
    const quiet = v.requests.length === before;
    const reopened = await v.evaluate(`$('cookie-settings').click(); ${look}`);
    let next = null;
    if (after.saved === null) {
      await v.follow('/about/');
      next = await v.evaluate(look);
    }
    results.push({ v, after, back, quiet, reopened, next, stored: await v.stored() });
  }
  return () => {
    const [removed, stuck] = results;
    report('Allow, then No thanks that can’t be saved', removed.v);
    ok(!removed.after.on && removed.after.saved === null && removed.after.said === 'Analytics is off.', 'the earlier Allow is removed instead');
    ok(!removed.next.on && removed.next.open, 'so the next page has no Analytics, and asks again');
    ok(!stuck.after.on && stuck.after.open && /couldn’t save this choice/.test(stuck.after.note) && stuck.after.said === stuck.after.note, `if that fails too, it says so: "${stuck.after.note}"`);
    ok(stuck.reopened.note === stuck.after.note && !stuck.reopened.on, 'opening Cookie settings again still says so');
    ok(!stuck.back.on && stuck.after.saved === 'allowed', 'and Analytics stays off on this page, also after Back');
    ok(removed.quiet && stuck.quiet && stuck.stored.cookies.length === 0, 'nothing more is sent, and no cookies are left');
  };
}

async function consentScriptFails() {
  const results = [];
  // It listens for this event just before it acts on the answer.
  const throws = `const real = window.addEventListener; window.addEventListener = function (type, ...rest) { if (type === 'pageshow') throw new Error('boom'); return real.call(this, type, ...rest); };`;
  for (const how of [{ lost: /ConsentBanner/ }, { beforeLoad: throws }]) {
    for (const answer of [null, 'allowed']) {
      const v = await visitor(how);
      await v.go('/about/');
      if (answer) await v.evaluate(`localStorage.setItem('analytics-consent', '${answer}')`);
      await v.go(`/?${PLAN}`);
      await v.evaluate('calculate()');
      await wait(1500);
      const seen = await v.evaluate(`return { frame: frame() !== null, controls: [...document.querySelectorAll('[data-consent]'), $('cookie-settings')].some((el) => el.checkVisibility({ visibilityProperty: true })), state: $('calculator').dataset.state }`);
      results.push({ v, seen, stored: await v.stored(), name: `${how.lost ? 'missing' : 'broken'}, ${answer ? 'allowed earlier' : 'never answered'}` });
    }
  }
  return () => {
    report('The consent script fails', results[0].v);
    for (const { v, seen, stored, name } of results) {
      ok(!seen.frame && !seen.controls && seen.state === 'shown', `${name}: Analytics is off, nothing to press, and the calculator works`);
      silent(v, stored, name);
    }
  };
}

async function elsewhere() {
  const v = await visitor();
  await v.go('/', localhost.base);
  await v.evaluate(`choose('allowed')`);
  await wait(1500);
  const frame = await v.evaluate('return frame() !== null');
  return () => {
    report('Allow on localhost, or any copy of the site', v);
    ok(!frame && v.requests.length === 0, 'Analytics never loads');
  };
}

async function blocked() {
  const v = await visitor({ gtag: 'blocked' });
  await v.go(`/?${PLAN}`);
  await v.evaluate(`choose('allowed'); calculate()`);
  await wait(800);
  const total = await v.evaluate(`return $('calculator').dataset.state`);
  return () => {
    report('Allowed, but gtag.js is blocked', v);
    ok(total === 'shown', 'the calculator works as usual');
    noLeak(v);
  };
}

try {
  // Independent visitors, so they can run side by side.
  const results = await Promise.all([
    unanswered(),
    noThanks(),
    allowWithPlan(0, 'gtag.js fast'),
    allowWithPlan(2000, 'gtag.js slow'),
    returning(),
    changeOfMind(),
    changeElsewhere(),
    cannotStore(),
    noThanksNotSaved(),
    consentScriptFails(),
    elsewhere(),
    blocked(),
  ]);
  for (const check of results) {
    try { check(); } catch (err) { process.exitCode = 1; console.log('  ✗', err.message); }
  }
  if (!process.exitCode) console.log(`\n${ok.passed} analytics checks passed.`);
} finally {
  await chrome.close();
  localhost.close();
}
