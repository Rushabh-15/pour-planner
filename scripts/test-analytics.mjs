/**
 * Proves what Google Analytics is actually told. Runs the REAL gtag.js for this
 * site in Chrome, captures every request it tries to make, and lets none leave.
 *
 *   npm run build && npm run test:analytics        (add --show to print each hit)
 *
 * Needs a network connection once, to download gtag.js. It is downloaded fresh on
 * purpose: Google builds this property's settings into it, so a change in the
 * Analytics admin that starts leaking plan data fails here.
 */
import { readFileSync } from 'node:fs';
import { checker, launchChrome, serveDist, wait } from './lib/browser.mjs';

const ok = checker();
const show = process.argv.includes('--show');
const GA_ID = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf-8').match(/G-[A-Z0-9]{6,}/)[0];
const gtagJs = Buffer.from(
  await (await fetch(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`)).arrayBuffer(),
);

// A plan whose values can't be mistaken for anything else in a request.
const PLAN = 'm=c&g=98765&h=13.5&e=gameday&i=h&b=61&w=27&s=12&n=4321&c=1&sn=Zanzibar';
const TAGS = 'utm_source=news&utm_campaign=june&gclid=CLICK123';
const PLAN_VALUES = /98765|98,765|13\.5|4321|Zanzibar|gameday/;
const PLAN_QUERY = /[?&](m|g|h|e|i|b|w|s|n|c|sn)=/;
// Google's own random or fixed identifiers: digits in these mean nothing.
const IDS = new Set(['cid', 'sid', '_p', 'gtm', 'tag_exp', 'z', 'ecid', 'gcs', 'gcd', 'tfd', '_et', 'uaw', 'ul', 'sr', 'uafvl']);

const server = await serveDist();
const chrome = await launchChrome();

/**
 * One visitor. `gtag`: ms until gtag.js arrives, or 'blocked'.
 * Collects every outside request except the download of gtag.js itself.
 */
async function visitor(gtag = 0) {
  const page = await chrome.newPage(`const $ = (id) => document.getElementById(id);
    const set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };`);
  const requests = [];
  page.onEvent(async (method, params) => {
    if (method === 'Page.javascriptDialogOpening') return;
    if (method !== 'Fetch.requestPaused') return;
    const { requestId, request } = params;
    if (request.url.startsWith(server.base)) return page.cdp('Fetch.continueRequest', { requestId });
    if (request.url.includes('/gtag/js') && gtag !== 'blocked') {
      await wait(gtag);
      return page.cdp('Fetch.fulfillRequest', {
        requestId, responseCode: 200, body: gtagJs.toString('base64'),
        responseHeaders: [{ name: 'content-type', value: 'text/javascript' }],
      }).catch(() => {});
    }
    requests.push(request);
    // Answer hits as Google would; otherwise gtag retries them another way.
    if (request.url.includes('/collect')) {
      return page.cdp('Fetch.fulfillRequest', { requestId, responseCode: 204 }).catch(() => {});
    }
    return page.cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  });
  await page.cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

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
    named: (name) => events().filter((e) => e.en === name),
    async press(key) {
      for (const type of ['keyDown', 'keyUp']) await page.cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: 9 });
    },
    async click(selector) {
      const at = await page.evaluate(`const el = document.querySelector('${selector}');
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const box = el.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }`);
      for (const type of ['mousePressed', 'mouseReleased']) await page.cdp('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    },
    go: (path) => page.cdp('Page.navigate', { url: server.base + path }),
    /** What Analytics left in the browser: [name, days it lasts]. */
    stored: async () => {
      const { cookies } = await page.cdp('Network.getCookies');
      const other = await page.evaluate('return [...Object.keys(localStorage), ...Object.keys(sessionStorage)]');
      return [...cookies.map((c) => [c.name, Math.round((c.expires - Date.now() / 1000) / 86400)]), ...other.map((k) => [k, 'storage'])];
    },
    address: () => page.evaluate('return location.pathname + location.search'),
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
    console.log(`    ${e.en}  dl=${e.dl?.replace(server.base, '')}  dr=${(e.dr ?? '').replace(server.base, '')}  ${extra}`);
  }
  for (const r of v.requests) if (!r.url.includes('/collect')) console.log('    other request:', r.url.slice(0, 160));
}
const noLeak = (v) => {
  const found = leaks(v);
  ok(found.length === 0, `no plan data in any request${found.length ? ` — LEAKED:\n      ${[...new Set(found)].join('\n      ')}` : ''}`);
};

const SETTLE = 7000; // gtag holds events for up to 5s to batch them
const CALCULATE = `set('guests', '98765'); set('hours', '13.5'); set('nonDrinkers', '4321'); $('calc-btn').click()`;

async function freshVisit() {
  const v = await visitor();
  await v.go('/');
  await wait(1500);
  // Real keys and a real click: gtag's form tracking ignores scripted ones.
  await v.evaluate(`$('guests').focus(); $('guests').select()`);
  await v.cdp('Input.insertText', { text: '777' });
  await v.press('Tab');
  await v.evaluate(CALCULATE);
  await wait(300);
  await v.click('#calc-btn');
  await wait(300);
  await v.evaluate(`document.querySelector('.skip-link').click()`); // hash change
  await wait(300);
  await v.evaluate(`set('hours', '12'); $('calc-btn').click(); window.scrollTo(0, document.body.scrollHeight)`);
  await wait(SETTLE);
  const before = v.named('page_view').length;
  const address = await v.address();
  await v.evaluate(`document.querySelector('footer a[href="/about/"]').click()`);
  await wait(SETTLE);
  return () => {
    report('Fresh visit → Calculate twice, follow an in-page link, scroll → About page', v);
    ok(/\?m=c&g=98765&h=12&/.test(address), 'the address bar holds the plan');
    ok(before === 1, `one page view for the page load, none for the plan changes (got ${before})`);
    ok(v.named('page_view').length === 2, `and one for the About page (got ${v.named('page_view').length})`);
    const about = v.named('page_view').at(-1);
    ok(about.dl === `${server.base}/about/` && about.dr === `${server.base}/`, 'About reports its address and the page it came from, without the plan');
    ok(v.named('form_start').length > 0, 'form tracking did fire, so it is covered here');
    noLeak(v);
  };
}

async function sharedLink(gtag, label) {
  const v = await visitor(gtag);
  await v.go(`/?${PLAN}&${TAGS}`);
  await wait(400);
  const total = await v.evaluate(`return $('out-total').textContent`);
  await wait(gtag + 1000);
  const address = await v.address();
  await v.evaluate(`$('hours').focus(); $('hours').select()`);
  await v.cdp('Input.insertText', { text: '9' });
  await v.press('Tab');
  await wait(SETTLE);
  const stored = await v.stored();
  return () => {
    report(`Shared link with campaign tags, ${label}`, v);
    ok(total !== '', 'the plan shows without waiting for Analytics');
    ok(address === `/?${PLAN}`, 'the address bar ends up as the plan');
    const views = v.named('page_view');
    // The privacy page lists these by name; update it if this ever changes.
    const names = stored.map(([name]) => name).sort().join();
    ok(names === `_ga,_ga_${GA_ID.slice(2)}`, `the only things stored are the two Analytics cookies (got ${names})`);
    ok(stored.every(([, days]) => days <= 400), `which last ${stored.map(([, days]) => days).join(' and ')} days`);
    ok(views.length === 1, `one page view (got ${views.length})`);
    ok(views[0]?.dl === `${server.base}/?${TAGS}`, `it reports the campaign tags and click ID (${views[0]?.dl.replace(server.base, '')})`);
    ok(v.named('form_start').length > 0, 'editing the shared plan was tracked, so it is covered here');
    noLeak(v);
  };
}

async function backToPlan() {
  const v = await visitor();
  await v.go(`/?${PLAN}`);
  await wait(1500);
  await v.evaluate(`document.querySelector('footer a[href="/contact/"]').click()`);
  await wait(1500);
  await v.evaluate(`history.back()`);
  await wait(SETTLE);
  const address = await v.address();
  return () => {
    report('Shared link → Contact page → Back', v);
    ok(address === `/?${PLAN}`, 'Back returns to the plan');
    noLeak(v);
  };
}

async function neverArrives() {
  const v = await visitor(7000);
  await v.go(`/?${PLAN}`);
  await wait(600);
  await v.cdp('Page.reload');
  await wait(600);
  const reloaded = await v.evaluate(`return $('guests').value + ' ' + $('out-total').textContent`);
  await wait(5500);
  const address = await v.address();
  await wait(5500);
  return () => {
    report('Shared link, gtag.js arrives far too late', v);
    ok(/^98765 \d/.test(reloaded), 'reloading meanwhile keeps the plan');
    ok(address === `/?${PLAN}`, 'the address bar stops waiting');
    noLeak(v);
  };
}

async function blocked() {
  const v = await visitor('blocked');
  await v.go(`/?${PLAN}&${TAGS}`);
  await wait(800);
  const address = await v.address();
  return () => {
    report('Shared link, gtag.js blocked', v);
    ok(address === `/?${PLAN}`, 'the address bar is the plan straight away');
    noLeak(v);
  };
}

try {
  // Independent visitors, so they can run side by side.
  const results = await Promise.all([
    freshVisit(),
    sharedLink(0, 'gtag.js fast'),
    sharedLink(1500, 'gtag.js slow'),
    backToPlan(),
    neverArrives(),
    blocked(),
  ]);
  const failures = [];
  for (const check of results) {
    try { check(); } catch (err) { failures.push(err); console.log('  ✗', err.message); }
  }
  if (failures.length) process.exitCode = 1;
  else console.log(`\n${ok.passed} analytics checks passed.`);
} finally {
  await chrome.close();
  server.close();
}
