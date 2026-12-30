/**
 * Checks that need a real browser: things happy-dom doesn't do (range inputs
 * snapping to their step, clicks landing before the script has loaded, layout,
 * and where the keyboard goes).
 *
 *   npm run build && npm run test:browser
 */
import { checker, distFile, launchChrome, serveDist, wait } from './lib/browser.mjs';

const ok = checker();

let releaseScript = null; // while a function, .js responses are waiting on it
let scriptGate = Promise.resolve();
const holdScript = () => { scriptGate = new Promise((r) => { releaseScript = r; }); };
const server = await serveDist(() => scriptGate);
const chrome = await launchChrome();
const { cdp, evaluate: page, until, onEvent } = await chrome.newPage(`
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
  await until(`root?.state !== 'loading' && document.readyState === 'complete'`, 'the island');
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


  // What Analytics does with the answer is checked in test-analytics.mjs.
  console.log('Consent banner:');
  const press = async (key, modifiers = 0) => {
    const text = key === 'Enter' ? { text: '\r' } : {};
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: { Tab: 9, Enter: 13 }[key], modifiers, ...text });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: { Tab: 9, Enter: 13 }[key], modifiers });
  };
  const focused = () => page(`return document.activeElement.innerText || document.activeElement.id`);
  const overlap = `const box = (el) => el.getBoundingClientRect();
    const b = box($('consent')), c = box($('calculator'));
    return !$('consent').hidden && b.height > 0 && b.bottom <= c.top && document.documentElement.scrollWidth <= innerWidth && b.height`;
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await open('/');
    const banner = await page(overlap);
    ok(banner && banner <= 160, `${width}px wide: above the calculator, never over it (${Math.round(banner)}px tall)`);
  }
  await cdp('Emulation.clearDeviceMetricsOverride');
  ok(await page(`const [no, yes] = [...document.querySelectorAll('[data-consent]')].map((el) => {
    const c = getComputedStyle(el), r = el.getBoundingClientRect();
    return [Math.round(r.width), r.height, c.color, c.backgroundColor, c.borderColor, c.fontSize, c.fontWeight].join();
  }); return no === yes`), 'No thanks and Allow are the same size and style');
  await page('calc()');
  ok(await page(`return root.state === 'shown' && query('g') === '40' && !$('consent').hidden`), 'the calculator works while it waits for an answer');

  await page(`$('cookie-settings').focus()`);
  await press('Enter');
  ok(await page(`return document.activeElement === $('consent')`), 'keyboard: Cookie settings moves focus to the banner');
  const stops = [];
  for (let i = 0; i < 3; i++) { await press('Tab'); stops.push(await focused()); }
  ok(stops.join() === 'Privacy policy,No thanks,Allow', `keyboard: Tab goes ${stops.join(' → ')}`);
  await press('Tab', 8);
  await press('Enter');
  ok(await page(`return $('consent').hidden && document.activeElement.id === 'cookie-settings'`), 'keyboard: Enter answers, and focus returns to Cookie settings');
  ok(await page(`return $('consent-announce').textContent === 'Analytics is off.' && $('consent-announce').getAttribute('role') === 'status'`),
     'screen readers: the result is announced');

  // The same key changing in another tab, while the settings are open here.
  const elsewhere = (change) => `${change}; dispatchEvent(new StorageEvent('storage', { key: 'analytics-consent' }))`;
  const status = `[$('consent').hidden ? 'closed' : 'open', $('consent-note').textContent, $('consent-announce').textContent, document.activeElement.id].join('|')`;
  const reopen = `document.querySelector('[data-consent="allowed"]').click(); $('cookie-settings').click()`;
  ok(await page(`${reopen}; ${elsewhere(`localStorage.removeItem('analytics-consent')`)}; return ${status}`) === 'open|||consent', 'storage cleared in another tab: no longer says Analytics is on, focus stays');
  ok(await page(`${reopen}; ${elsewhere(`localStorage.setItem('analytics-consent', 'denied')`)}; return ${status}`) === 'closed|Analytics is off.|Analytics is off.|cookie-settings', 'answered in another tab: closes, and focus returns to Cookie settings');
  ok(await page(`${reopen}; $('guests').focus(); ${elsewhere(`localStorage.setItem('analytics-consent', 'denied')`)}; return ${status}`) === 'closed|Analytics is off.|Analytics is off.|guests', 'unless the visitor has moved on: then focus stays where it is');

  await open('/about/', undefined);
  ok(await page(`return $('consent').hidden`), 'the answer holds on the next page');

  // Buttons only once they work. The banner's space is kept meanwhile, so nothing jumps.
  const controls = `[...document.querySelectorAll('[data-consent]'), $('cookie-settings')].filter((el) => el.checkVisibility({ visibilityProperty: true })).length`;
  const top = `$('calculator').getBoundingClientRect().top + scrollY`;
  await open('/', `window.seen = [${controls}, ${top}]`);
  ok(await page(`return window.seen[0] === 0 && ${controls}`) === 1, 'already answered: Cookie settings appears once the script works');
  await page('localStorage.clear()');
  await open('/', `window.seen = [${controls}, ${top}]`);
  ok(await page(`return window.seen[0] === 0 && ${controls}`) === 3, 'not answered: no banner or settings button until the script works, then both');
  ok(await page(`return window.seen[1] === ${top}`), 'and the page does not move when they appear');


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


  await page(`set('guests', '900')`);
  const edited = await page(`return root.result`);
  await page(`set('guests', '1000')`);
  ok(edited === 'outdated' && await page(`return root.result === 'current' && root.state === 'shown' && $('mix-beer').value === '65' && labels() === '66/4/30'`),
     'its exact mix still counts as unchanged, though the slider can only show 65');
  const strength = (v) => page(`document.querySelector('[name=intensity][value=${v}]').click(); return root.result`);
  ok(await strength('light') === 'outdated' && await strength('heavy') === 'current', 'intensity: changed, then changed back');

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


  console.log('Links to a section of the same page:');
  const PLAN = '?m=c&g=80&h=4&e=bbq&i=m&b=70&w=15&s=15&n=6&c=0';
  const HOME = ['Calculate', 'How it works', 'FAQ'].map((name) => ['header', name]).concat(
    ['Party alcohol calculator', 'How it works', 'The guide', 'FAQ'].map((name) => ['footer', name]));
  const WEDDING = [['header', 'Calculate'], ['header', 'FAQ'], ['footer', 'The guide'], ['footer', 'FAQ']];
  for (const [path, links] of [['/', HOME], ['/wedding-alcohol-calculator/', WEDDING]]) {
    await open(path + PLAN);
    await page(`window.sameLoad = true; set('guests', '150')`);
    const kept = `window.sameLoad && root.state === 'stale' && $('guests').value === '150' && $('out-summary').textContent.includes('80 guests') && query('g') === '80'`;
    for (const [area, name] of links) {
      const link = `[...document.querySelectorAll('${area} a')].find((a) => a.textContent.trim() === '${name}')`;
      const hash = await page(`const a = ${link}; setTimeout(() => a.click()); return a.hash`);
      await until(`location.hash === '${hash}' && document.readyState === 'complete' && root.state !== 'loading'`, name);
      const after = await page(`return !!(${kept}) && location.pathname === '${path}'`);
      await page(`setTimeout(() => history.back())`);
      await until(`location.hash === '' && document.readyState === 'complete' && root.state !== 'loading'`, 'Back');
      ok(after && await page(`return !!(${kept})`), `${path} ${area} "${name}": the plan and unsaved edits survive the click, and Back`);
    }
  }
  await open('/' + PLAN);
  await page(`document.querySelector('header a[href$="#calculator"]').click(); set('guests', '150'); calc()`);
  await page(`setTimeout(() => history.back())`);
  await wait(300);
  ok(await page(`return query('g') === '150' && $('out-summary').textContent.includes('150 guests')`), 'Back after recalculating: the address still describes the plan on screen');


  console.log('Back, when the browser did not keep the page in memory:');
  for (const [path, expected] of [['/', '/40/4/birthday/moderate/45/30/25/false'], ['/' + PLAN, `${PLAN}/80/4/bbq/moderate/70/15/15/false`]]) {
    await open(path);
    // Every kind of control, changed. An unload listener keeps the page out of Chrome's back/forward memory.
    await page(`addEventListener('unload', () => {}); pick('preset', 'nye'); set('mix-wine', '80'); $('sig-toggle').checked = true; $('sig-toggle').dispatchEvent(new Event('change')); setTimeout(() => { location.href = '/about/'; })`);
    await until(`location.pathname === '/about/' && document.readyState === 'complete'`, 'About');
    await page(`setTimeout(() => history.back())`);
    await until(`location.pathname === '/' && document.readyState === 'complete' && root.state !== 'loading'`, 'Back');
    await wait(300); // the browser puts old values back late
    const now = await page(`return [location.search, $('guests').value, $('hours').value, $('preset').value, document.querySelector('[name=intensity]:checked').value, labels(), $('sig-toggle').checked].join('/')`);
    ok(await page(`return performance.getEntriesByType('navigation')[0].type === 'back_forward'`) && now === expected, `${path.slice(0, 5)}: the form matches ${path === '/' ? 'a fresh visit' : 'the plan on screen'}, not a mix of old and new`);
    ok(await page(`return ['beer', 'wine', 'spirits'].map((d) => $('mix-' + d).value).join('/') === labels()`), 'and the sliders agree with their labels');
  }

  console.log('Link notes, on Back:');
  const NOTED = '/?m=c&g=80&h=abc&e=bbq&i=m&b=70&w=15&s=15&n=6&c=0';
  const notes = `(root.linkNotes ? JSON.parse(root.linkNotes).defaulted.join() : 'none')`;
  const plan = `[$('out-summary').textContent.match(/\\d+ guests/)?.[0], ${notes}].join(' ')`;
  for (const [name, forget] of [['kept in memory', ''], ['not kept in memory', `addEventListener('unload', () => {});`]]) {
    await open(NOTED);
    await page(`${forget} setTimeout(() => { location.href = '/about/'; })`);
    await until(`location.pathname === '/about/' && document.readyState === 'complete'`, 'About');
    await page(`setTimeout(() => history.back())`);
    await until(`location.pathname === '/' && document.readyState === 'complete' && root.state !== 'loading'`, 'Back');
    ok(await page(`return ${plan}`) === '80 guests h', `left and came back, page ${name}: the notes are there`);
  }
  await open(NOTED);
  const hop = (id) => page(`document.querySelector('header a[href="#${id}"]').click(); return ${plan}`);
  const goBack = async () => { await page(`setTimeout(() => history.back())`); await wait(300); return page(`return ${plan}`); };
  ok(await hop('faq') === '80 guests h' && await goBack() === '80 guests h', 'a same-page link and Back keep them');
  await hop('calculator');
  ok(await page(`calc(); return ${plan}`) === '80 guests none' && await goBack() === '80 guests h', 'confirmed with Calculate: cleared. Back at the original link: there again');
  await hop('calculator');
  await page(`set('guests', '150'); calc()`);
  ok(await goBack() === '150 guests none' && await page(`return query('g') === '150' && query('h') === '4'`), 'Back with another plan on screen: that plan and its address stay, without the notes');

  console.log('Slow script:');
  const SHARED = '/' + PLAN;
  const look = `({ state: root.state, cue: $('calc-status').checkVisibility() ? $('calc-status').innerText : '', panel: $('calc-error').checkVisibility() ? $('calc-error').innerText : '',
    placeholder: $('results-empty').checkVisibility() ? $('results-empty').innerText : '', form: [$('guests').value, $('hours').value, $('preset').value].join(), customize: $('customize').checkVisibility({ visibilityProperty: true }), focus: document.activeElement.id })`;
  let seen;
  await open('/', `calc(); window.seen = ${look}; set('guests', '150')`);
  seen = await page(`return window.seen`);
  ok(seen.state === 'loading' && /^Still loading/.test(seen.cue) && !seen.panel, `Calculate says so: "${seen.cue}"`);
  await until(`root.state === 'shown'`, 'the queued Calculate');
  ok(await page(`return query('g') === '150' && !$('calc-status').checkVisibility()`), 'the list appears once it arrives, with what was typed after pressing, and the message goes');
  await open('/', `await new Promise((r) => setTimeout(r, 2300)); window.seen = ${look}`);
  seen = await page(`return window.seen`);
  ok(/^Still loading/.test(seen.cue) && seen.form === '40,4,birthday' && !seen.panel, 'left alone it says so after two seconds, and is not called a failure');
  ok(await page(`return root.state === 'empty' && !$('calc-status').checkVisibility()`), 'and that goes too once the script arrives');
  await open(SHARED, `window.seen = ${look}; set('hours', '6')`);
  seen = await page(`return window.seen`);
  ok(/Opening the shared plan/.test(seen.placeholder) && seen.form === ',,' && !seen.customize, `shared link: no default values, and it says "${seen.placeholder.split('\n')[0]}"`);
  ok(await page(`return root.state === 'stale' && $('guests').value === '80' && $('hours').value === '6' && $('preset').value === 'bbq' && $('customize').checkVisibility({ visibilityProperty: true })`),
     'then the plan opens, keeping what was typed meanwhile');

  const hint = `$('preset-blurb').innerText.trim()`;
  const height = `$('preset-blurb').offsetHeight`;
  await open('/', `window.seen = [${hint}, ${height}]`);
  ok(await page(`return window.seen.join() === [${hint}, ${height}].join() && ${hint} !== ''`), 'the event hint does not change when the script arrives');
  await open(SHARED, `window.seen = [${hint}, ${height}]`);
  ok(await page(`return window.seen[0] === '' && window.seen[1] === ${height} && ${hint}`) === 'Beer-heavy and casual.', 'shared link: no hint until the plan is read, then the right one, in the same space');
  await open('/', `set('preset', 'wedding'); window.seen = ${hint}`);
  ok(await page(`return window.seen === '' && ${hint} !== '' && $('preset').value === 'wedding'`), 'another event picked early: the first event’s hint goes, and the right one follows');

  // WebKit does this for an inline script that had to wait for the stylesheet.
  await open('/', `for (const el of document.querySelectorAll('#consent script:not([src]), #calculator script:not([src])')) el.dispatchEvent(new Event('load')); window.seen = [root.state, $('consent').hidden].join()`);
  ok(await page(`return window.seen === 'loading,false' && root.state === 'empty' && ${controls} === 3`), 'an inline script’s own load event is not taken for the main script failing');

  console.log('Script that never takes over:');
  await cdp('Network.enable');
  const block = (urls) => cdp('Network.setBlockedURLs', { urls });
  /** Runs in every page opened until undo() is called. */
  const sabotage = async (source) => {
    const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source });
    return () => cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  };
  for (const [name, breakIt] of [
    ['blocked', async () => { await block(['*Calculator*.js']); return () => block([]); }],
    ['missing', async () => { scriptGate = Promise.resolve(false); return () => { scriptGate = Promise.resolve(); }; }],
    ['failed import', async () => { await block(['*site.config*.js']); return () => block([]); }],
    ['error during startup', () => sabotage(`const real = Document.prototype.getElementById; Document.prototype.getElementById = function (id) { return id === 'mix-total' ? null : real.call(this, id); };`)],
  ]) {
    const undo = await breakIt();
    await open('/');
    seen = await page(`return ${look}`);
    ok(seen.state === 'failed' && /didn’t load/.test(seen.panel) && !seen.cue && !seen.placeholder, `${name}: says the calculator didn’t load`);
    seen = await page(`set('guests', '150'); calc(); return ${look}`);
    ok(seen.focus === 'calc-error' && seen.state === 'failed' && seen.form.startsWith('150,'), `${name}: Calculate leads to that message, and keeps what was typed`);
    await open(SHARED);
    seen = await page(`return ${look}`);
    ok(seen.state === 'failed' && /plan is still in the link/.test(seen.panel) && [',,', '80,4,bbq'].includes(seen.form) && !seen.customize, `${name}: a shared link never shows the default values, and says the plan is still in it`);
    await undo();
    await page(`setTimeout(() => $('calc-error-reload').click())`);
    await until(`root.state === 'shown'`, 'Reload');
    ok(await page(`return $('out-summary').textContent.includes('80 guests')`), `${name}: Reload opens the plan once the problem is gone`);
  }
  await open('/');
  ok(await page(`return root.state === 'empty' && !$('calc-error').checkVisibility()`), 'a normal visit shows none of this');

  console.log('Consent script that never takes over:');
  for (const [name, breakIt] of [
    ['blocked', async () => { await block(['*ConsentBanner*.js']); return () => block([]); }],
    ['failed import', async () => { await block(['*site.config*.js']); return () => block([]); }],
    ['error during startup', () => sabotage(`Object.defineProperty(document, 'cookie', { get() { throw new Error('boom'); } });`)],
  ]) {
    const undo = await breakIt();
    await open('/');
    ok(await page(`return ${controls} === 0 && $('consent').hidden`), `${name}: no buttons that do nothing, and no gap where the banner would be`);
    // The failed import is one the calculator needs too.
    if (name !== 'failed import') ok(await page(`calc(); return root.state === 'shown'`), 'and the calculator works');
    await undo();
  }

  console.log('Pressing Calculate again while it fails:');
  const panelText = `$('calc-error').innerText`;
  /** Press Calculate from down at the button. True if that visibly changed the panel, brought it into view and focused it. */
  const press2 = () => page(`$('calc-btn').scrollIntoView({ block: 'start', behavior: 'instant' }); $('calc-btn').focus(); const before = ${panelText}; calc();
    await new Promise((r) => setTimeout(r, 700)); const box = $('calc-error').getBoundingClientRect();
    return !$('calc-error').hidden && ${panelText} !== before && box.top >= 0 && box.bottom <= innerHeight && document.activeElement === $('calc-error') && ${panelText}.match(/attempt \\d+/)?.[0]`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 600, deviceScaleFactor: 1, mobile: false });
  await open('/');
  await page(`console.error = () => {}; window.realFormat = Number.prototype.toLocaleString; Number.prototype.toLocaleString = () => { throw new Error('boom'); }; calc()`);
  ok(await page(`return root.state === 'crashed' && !/attempt/.test(${panelText})`), 'first crash: the panel appears');
  const again = [await press2(), await press2()];
  ok(again.join() === 'attempt 2,attempt 3', `every press after that changes it, shows it and focuses it (${again.join(', ')})`);
  await page(`Number.prototype.toLocaleString = window.realFormat; calc()`);
  ok(await page(`return root.state === 'shown' && $('calc-error').hidden`), 'and it goes once Calculate works');
  await block(['*Calculator*.js']);
  await open('/');
  const dead = [await press2(), await press2()];
  ok(dead.join() === 'attempt 1,attempt 2', `the same when the calculator didn’t load (${dead.join(', ')})`);
  await block([]);
  await cdp('Emulation.clearDeviceMetricsOverride');

  console.log('Print date:');
  await open('/' + PLAN);
  const dayAfter = (days) => page(`return new Date(performance.timeOrigin + ${days} * 864e5).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })`);
  const printed = () => page(`return document.querySelector('.print-generated').textContent.trim()`);
  const [today, tomorrow, later] = [await dayAfter(0), await dayAfter(1), await dayAfter(2)];
  /** The page stays open while the calendar moves on. */
  const daysLater = (days) => page(`window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...args) { if (args.length) super(...args); else super(performance.timeOrigin + ${days} * 864e5); } }`);
  ok((await printed()).endsWith(today), 'dated today to begin with');
  await daysLater(1);
  await cdp('Page.printToPDF', {});
  ok((await printed()).endsWith(tomorrow), `printed from the browser a day later: "${await printed()}"`);
  await daysLater(2);
  await page(`$('print-btn').click()`);
  ok((await printed()).endsWith(later) && await page(`return document.querySelectorAll('.print-item').length > 5 && root.state === 'shown'`), 'the same from the Print button, with the list intact');

  console.log('The error page:');
  const buttons = `[...document.querySelectorAll('main section :is(a, button)')].filter((el) => el.checkVisibility()).map((el) => el.innerText).join()`;
  for (const path of ['/500', '/500.html']) {
    await cdp('Page.navigate', { url: server.base + path });
    await until(`document.readyState === 'complete' && $('reload-btn')`, path);
    ok(await page(`return ${buttons}`) === 'Back to the calculator' && !/reload/i.test(await page(`return document.querySelector('main').innerText`)), `at ${path}: a way back to the calculator, and no Reload, which would only reload this page`);
  }
  onEvent((method, { requestId }) => {
    if (method === 'Fetch.requestPaused') cdp('Fetch.fulfillRequest', { requestId, responseCode: 500, body: distFile('/500.html').body.toString('base64'), responseHeaders: [{ name: 'content-type', value: 'text/html' }] });
  });
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*/about/' }] });
  await cdp('Page.navigate', { url: `${server.base}/about/` });
  await until(`document.readyState === 'complete' && $('reload-btn')`, 'the error at /about/');
  ok(await page(`return ${buttons}`) === 'Back to the calculator,Reload the page', 'served at an address that failed: Reload is there too');
  await cdp('Fetch.disable');
  await page(`setTimeout(() => $('reload-btn').click())`);
  await until(`document.readyState === 'complete' && document.title.startsWith('About')`, 'Reload');
  ok(true, 'and it loads the page once the problem is gone');

  console.log('JavaScript off:');
  await cdp('Emulation.setScriptExecutionDisabled', { value: true });
  for (const path of ['/', SHARED]) {
    await cdp('Page.navigate', { url: server.base + path });
    await wait(400);
    ok(await page(`const text = $('calculator').innerText; return /needs JavaScript/.test(text) && !$('calc-form').checkVisibility() && !/will appear here/.test(text)`), `${path.slice(0, 5)}: says the calculator needs it, instead of showing a form that can’t work`);
  }
  await cdp('Emulation.setScriptExecutionDisabled', { value: false });

  console.log(`\n${ok.passed} browser checks passed.`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await chrome.close();
  server.close();
}
