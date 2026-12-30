/**
 * Checks that need a real browser: things happy-dom doesn't do (range inputs
 * snapping to their step, clicks landing before the script has loaded, the
 * order analytics and the island run in).
 *
 *   npm run build && npm run test:browser
 *
 * Drives an installed Chrome over its DevTools port, so there is no dependency
 * to add. Set CHROME_PATH if it isn't found. All outside requests are blocked.
 */
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((p) => p && existsSync(p));
if (!chromePath) {
  console.error('Chrome not found — set CHROME_PATH to run the browser checks.');
  process.exit(1);
}

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── static server for dist/, able to hold back the island's script ──────────
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
let releaseScript = null; // while a function, .js responses are waiting on it
let scriptGate = Promise.resolve();
const holdScript = () => { scriptGate = new Promise((r) => { releaseScript = r; }); };
const server = http.createServer(async (req, res) => {
  let file = join(dist, new URL(req.url, 'http://x').pathname);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  if (extname(file) === '.js') await scriptGate;
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ── Chrome ──────────────────────────────────────────────────────────────────
const profile = mkdtempSync(join(tmpdir(), 'hmb-chrome-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', `--user-data-dir=${profile}`,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank',
]);
const debugPort = await new Promise((resolve, reject) => {
  let log = '';
  chrome.stderr.on('data', (d) => {
    log += d;
    const m = log.match(/ws:\/\/[^:]+:(\d+)/);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', () => reject(new Error('Chrome exited early:\n' + log)));
});
const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { socket.onopen = r; });
const pending = new Map();
let nextId = 0;
socket.onmessage = (e) => {
  const m = JSON.parse(e.data);
  pending.get(m.id)?.(m);
  pending.delete(m.id);
};
const send = (method, params = {}) =>
  new Promise((r) => { pending.set(++nextId, r); socket.send(JSON.stringify({ id: nextId, method, params })); });

/** Run code in the page, with a few shorthands in scope. Returns its value. */
async function page(code) {
  const { result } = await send('Runtime.evaluate', {
    expression: `(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };
      const pick = (id, v) => { set(id, v); $(id).dispatchEvent(new Event('change', { bubbles: true })); };
      const calc = () => $('calc-btn').click();
      const root = $('calculator')?.dataset;
      const query = (k) => new URLSearchParams(location.search).get(k);
      const labels = () => ['beer', 'wine', 'spirits'].map((d) => parseInt($('out-' + d).textContent)).join('/');
      ${code}
    })()`,
    awaitPromise: true, returnByValue: true, userGesture: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
async function until(code, what) {
  for (let i = 0; i < 100; i++) {
    if (await page(`return !!(${code})`).catch(() => false)) return;
    await wait(50);
  }
  throw new Error(`timed out waiting for ${what}`);
}
/** Open a path. `early`: code to run while the island's script is held back. */
async function open(path, early) {
  if (early) holdScript();
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: base + path });
  if (early) {
    await until(`$('calc-btn')`, 'the server HTML');
    await page(early);
    await wait(150); // long enough for a native form submit to navigate away
    releaseScript();
  }
  await until(`root.state !== 'loading' && document.readyState === 'complete'`, 'the island');
}

try {
  await send('Page.enable');

  // ════════════ tests ════════════

  console.log('Using the form before the script has loaded:');
  await open('/', `set('guests', '150'); set('nonDrinkers', '12'); calc()`);
  await until(`root.state === 'shown'`, 'the queued Calculate');
  ok(await page(`return $('guests').value === '150' && query('g') === '150' && query('n') === '12'`),
     'an early Calculate runs once the script loads, with what was typed');
  ok(await page(`return performance.getEntriesByType('navigation').length === 1 && !location.search.includes('guests=')`),
     'and never submits the form natively');
  await open('/', `set('guests', '150')`);
  ok(await page(`return $('guests').value === '150' && root.state === 'empty'`), 'typing without Calculate is kept, nothing is calculated');
  await open('/', `set('preset', 'nye'); set('hours', '7')`);
  ok(await page(`return $('preset').value === 'nye' && $('hours').value === '7' && $('sig-toggle').checked && labels() !== '45/30/25'`),
     'an early event pick applies its own mix and signature, and later edits win');
  await open('/?m=c&g=80&h=4&e=bbq&i=m&b=70&w=15&s=15&n=0&c=0', `set('guests', '150')`);
  ok(await page(`return $('guests').value === '150' && root.state === 'stale' && query('g') === '80' && $('preset').value === 'bbq'`),
     'on a shared link: the plan shows, the typed value stays and marks it out of date');


  console.log('Analytics:');
  // gtag.js usually runs after the island has rewritten the URL. It reports
  // config.page_location, or the address at that moment when that isn't set.
  const reported = `const config = [...dataLayer].map((a) => [...a]).find((a) => a[0] === 'config');
    const seen = new URL(config[2]?.page_location ?? location.href).searchParams.get('utm_source');`;
  await open('/?m=c&g=80&h=4&e=birthday&i=m&b=45&w=30&s=25&n=0&c=0&utm_source=news');
  ok(await page(`${reported} return seen === 'news'`), 'a plan link with UTM tags still reports them');
  ok(await page(`return root.state === 'shown' && query('utm_source') === null`), 'and the address bar holds only the plan');
  await open('/?utm_source=news');
  await page('calc()');
  ok(await page(`${reported} return seen === 'news' && query('utm_source') === null`), 'so does Calculate on a tracking link');


  console.log('Drink mix (sliders snap to 5% steps here, unlike happy-dom):');
  const urlMix = `['b', 'w', 's'].map(query).join('/')`;
  await open('/');
  await page(`pick('preset', 'gameday'); calc()`);
  const gameday = await page(`return [labels(), ${urlMix}].join(' ')`);
  ok(gameday === '66/4/30 66/4/30', `Game day: labels and calculation agree (got ${gameday})`);
  ok(await page(`return $('mix-beer').step === '5'`), 'sliders keep their 5% steps');
  await page(`set('mix-beer', '55'); calc()`);
  const dragged = await page(`return [labels(), ${urlMix}].join(' ')`);
  ok(dragged.split(' ')[0] === dragged.split(' ')[1] && dragged.startsWith('55/'), `after dragging a slider they still agree (got ${dragged})`);
  ok(dragged.split(' ')[0].split('/').reduce((a, n) => a + Number(n), 0) === 100, 'and total 100%');
  await open('/?m=c&g=1000&h=4&e=gameday&i=h&b=66&w=4&s=30&n=0&c=0');
  const beers = await page(`const before = $('breakdown').innerText; calc(); return [before, $('breakdown').innerText]`);
  ok(/5,082/.test(beers[0]) && beers[0] === beers[1], 'a 66/4/30 link: Calculate with nothing changed gives the same list');


  console.log('Legacy links:');
  for (const [name, link, total] of [
    ['quick', '/?m=q&g=80&h=5&e=wedding&i=h&b=35&w=45&s=20&n=0&c=0', '529'],
    ['build', '/?m=b&g=80&h=5&e=gameday&i=h&b=66&w=4&s=30&n=0&c=1&sn=Paloma', null],
  ]) {
    await open(link);
    const [before, after] = await page(`const snap = () => $('results').innerText; const a = snap(); const t = $('out-total').textContent; calc(); return [[a, t], [snap(), $('out-total').textContent]]`);
    ok(before[0] === after[0] && (!total || after[1] === total), `${name} link: Calculate with nothing changed gives the same list (${after[1]} drinks)`);
    ok(await page(`return query('m') === 'c' && root.state === 'shown'`), `${name} link: the address bar now holds a custom-mode plan`);
  }
  await open('/?m=q&g=80&h=5&e=wedding&i=h&b=35&w=45&s=20&n=0&c=0');
  ok(await page(`return labels() === '50/30/20' && document.querySelector('[name=intensity]:checked').value === 'moderate'`),
     'quick link: the form shows the mix and intensity it really used');

  console.log(`\n${pass} browser checks passed.`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  socket.close();
  chrome.removeAllListeners('exit');
  const gone = new Promise((r) => { chrome.once('exit', r); });
  chrome.kill();
  await Promise.race([gone, wait(2000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  server.close();
}
