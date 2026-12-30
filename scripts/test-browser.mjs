/**
 * Checks that need a real browser: things happy-dom doesn't do (range inputs
 * snapping to their step, clicks landing before the script has loaded, the
 * order analytics and the island run in).
 *
 *   npm run build && npm run test:browser
 */
import { checker, launchChrome, serveDist, wait } from './lib/browser.mjs';

const ok = checker();

let releaseScript = null; // while a function, .js responses are waiting on it
let scriptGate = Promise.resolve();
const holdScript = () => { scriptGate = new Promise((r) => { releaseScript = r; }); };
const server = await serveDist(() => scriptGate);
const chrome = await launchChrome();
const { cdp, evaluate: page, until } = await chrome.newPage(`
  const $ = (id) => document.getElementById(id);
  const set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); };
  const pick = (id, v) => { set(id, v); $(id).dispatchEvent(new Event('change', { bubbles: true })); };
  const calc = () => $('calc-btn').click();
  const root = $('calculator')?.dataset;
  const query = (k) => new URLSearchParams(location.search).get(k);
  const labels = () => ['beer', 'wine', 'spirits'].map((d) => parseInt($('out-' + d).textContent)).join('/');
`);

/** Open a path. `early`: code to run while the island's script is held back. */
async function open(path, early) {
  if (early) holdScript();
  await cdp('Page.navigate', { url: 'about:blank' });
  await cdp('Page.navigate', { url: server.base + path });
  if (early) {
    await until(`$('calc-btn')`, 'the server HTML');
    await page(early);
    await wait(150); // long enough for a native form submit to navigate away
    releaseScript();
  }
  await until(`root.state !== 'loading' && document.readyState === 'complete'`, 'the island');
}

try {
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


  console.log('Blocked copying:');
  const blockedLabel = `Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    document.execCommand = () => false;
    calc(); $('share-btn').click(); await new Promise((r) => setTimeout(r, 50));
    return document.querySelector('label[for="manual-copy-text"]').innerText;`;
  await open('/');
  const onDesktop = await page(blockedLabel);
  ok(/Press Ctrl\/⌘\+C/.test(onDesktop) && !/hold/.test(onDesktop), `with a mouse: "${onDesktop}"`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  await open('/');
  const onTouch = await page(blockedLabel);
  ok(/Press and hold/.test(onTouch) && !/Ctrl/.test(onTouch), `on a touch screen: "${onTouch}"`);

  console.log(`\n${ok.passed} browser checks passed.`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await chrome.close();
  server.close();
}
