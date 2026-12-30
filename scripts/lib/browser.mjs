/**
 * Shared harness for the checks that need a real browser. Serves dist/ and
 * drives an installed Chrome over its DevTools port, so there is no dependency
 * to add. Set CHROME_PATH if Chrome isn't found.
 */
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A counter of passed checks, printing each one. */
export function checker() {
  const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); ok.passed++; };
  ok.passed = 0;
  return ok;
}

/** The file dist/ would serve for an address, or null for a 404. */
export function distFile(url) {
  let file = join(dist, new URL(url, 'http://x').pathname);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file) && existsSync(`${file}.html`)) file += '.html'; // /500, as Cloudflare does
  if (!existsSync(file)) return null;
  return { type: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) };
}

/** Serve dist/. `beforeScript()` may hold back .js files with a promise, or lose them by giving false. */
export async function serveDist(beforeScript = async () => {}) {
  const server = http.createServer(async (req, res) => {
    const file = distFile(req.url);
    if (!file) { res.writeHead(404); res.end(); return; }
    if (file.type === 'text/javascript' && (await beforeScript()) === false) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-cache' });
    res.end(file.body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Start Chrome. Nothing but 127.0.0.1 resolves, so no outside request can leave. */
export async function launchChrome() {
  const chromePath = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find((p) => p && existsSync(p));
  if (!chromePath) throw new Error('Chrome not found — set CHROME_PATH to run the browser checks.');

  const profile = mkdtempSync(join(tmpdir(), 'pour-planner-chrome-'));
  const chrome = spawn(chromePath, [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', `--user-data-dir=${profile}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank',
  ]);
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    chrome.stderr.on('data', (d) => {
      log += d;
      const m = log.match(/ws:\/\/\S+/);
      if (m) resolve(m[0]);
    });
    chrome.on('exit', () => reject(new Error('Chrome exited early:\n' + log)));
  });
  const socket = new WebSocket(endpoint);
  await new Promise((r) => { socket.onopen = r; });

  let nextId = 0;
  const pending = new Map();
  const listeners = new Map(); // sessionId → (method, params) => void
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    else listeners.get(m.sessionId)?.(m.method, m.params);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      pending.set(++nextId, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
    });

  /** A tab with its own cookies. `prelude` is code in scope of every evaluate(). */
  async function newPage(prelude = '') {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp('Page.enable');
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    /** Run code in the page and return its value. */
    async function evaluate(code) {
      const result = await cdp('Runtime.evaluate', {
        expression: `(async () => { ${prelude}\n${code} })()`,
        awaitPromise: true, returnByValue: true, userGesture: true,
      });
      const failure = result.exceptionDetails;
      if (failure) throw new Error(failure.exception?.description ?? failure.text);
      return result.result.value;
    }
    async function until(code, what) {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(`return !!(${code})`).catch(() => false)) return;
        await wait(50);
      }
      throw new Error(`timed out waiting for ${what}`);
    }
    return { cdp, evaluate, until, onEvent: (fn) => listeners.set(sessionId, fn) };
  }

  async function close() {
    socket.close();
    chrome.removeAllListeners('exit');
    const gone = new Promise((r) => { chrome.once('exit', r); });
    chrome.kill();
    await Promise.race([gone, wait(2000)]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { newPage, close };
}
