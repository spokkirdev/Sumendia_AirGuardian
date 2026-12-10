// Cliente mínimo de Chrome DevTools Protocol (sin dependencias: Node ≥ 22 trae WebSocket y fetch).
// Arranca el servidor local y un Chrome sin interfaz, y ofrece utilidades para las pruebas E2E.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ROOT = new URL('../../', import.meta.url);
const ROOT_PATH = decodeURIComponent(ROOT.pathname).replace(/^\/([A-Za-z]:)/, '$1');

const CHROME_CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);

export function findChrome() {
  const c = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!c) throw new Error('No se encuentra Chrome. Indica la ruta con la variable CHROME.');
  return c;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Arranca `serve.py` en un puerto libre y espera a que responda. */
export async function startServer({ port = 8765 + Math.floor(Math.random() * 500), dir } = {}) {
  const args = ['run', 'serve.py', '--no-browser', '--port', String(port)];
  if (dir) args.push('--dir', dir);
  const proc = spawn('uv', args, { cwd: ROOT_PATH, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.ok) return { url, port, stop: () => killTree(proc), log: () => log }; } catch { /* aún no */ }
    await sleep(150);
  }
  killTree(proc);
  throw new Error(`El servidor no arrancó:\n${log}`);
}

function killTree(proc) {
  if (proc.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  else proc.kill('SIGTERM');
}

/** Lanza Chrome sin interfaz. `webgl: false` simula un equipo sin WebGL. */
export async function launchChrome({ webgl = true, width = 1280, height = 800 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'ag-chrome-'));
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`,
    ...(webgl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--disable-3d-apis', '--disable-gpu']),

    // en los ejecutores Linux de la CI, el sandbox de Chrome choca con las restricciones de AppArmor
    ...(process.env.CI ? ['--no-sandbox'] : []),
  ];
  const proc = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error(`Chrome no respondió:\n${buf}`)), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    proc.on('exit', (c) => reject(new Error(`Chrome terminó (${c}):\n${buf}`)));
  });
  const browser = await connect(wsUrl);
  const close = async () => {
    try { await browser.send('Browser.close'); } catch { /* ya cerrado */ }
    browser.ws.close();
    await sleep(300);
    if (proc.exitCode === null) proc.kill();
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltarlo */ }
  };
  return { browser, close };
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const handlers = new Set();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.message} ${msg.error.data || ''}`)); else res(msg.result);
      } else handlers.forEach((h) => h(msg));
    };
    ws.onerror = (e) => reject(e);
    ws.onopen = () => resolve({
      ws,
      send: (method, params = {}, sessionId) => new Promise((res, rej) => {
        const mid = ++id;
        pending.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
      on: (h) => handlers.add(h),
    });
  });
}

/** Abre una pestaña y devuelve utilidades: evaluar, esperar, pulsar, capturar y errores recogidos. */
/**
 * Abre una pestaña. serviceWorker: false (por defecto) hace que sus peticiones se salten el service
 * worker de la versión compilada, para que la intercepción de red y cada prueba sean independientes.
 */
export async function openPage(browser, { mobile = null, intercept = null, serviceWorker = false } = {}) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => browser.send(m, p, sessionId);
  const problems = []; // errores de consola, excepciones y violaciones de CSP
  const requests = []; // todas las URL pedidas (para comprobar que no hay terceros)
  browser.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    const p = msg.params;
    if (msg.method === 'Runtime.exceptionThrown') problems.push(`excepción: ${p.exceptionDetails.exception?.description || p.exceptionDetails.text}`);
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') problems.push(`console.error: ${p.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (msg.method === 'Log.entryAdded' && (p.entry.level === 'error' || p.entry.source === 'security')) problems.push(`log(${p.entry.source}): ${p.entry.text} ${p.entry.url || ''}`);
    if (msg.method === 'Network.requestWillBeSent') requests.push(p.request.url);
    if (msg.method === 'Fetch.requestPaused') {
      // intercept(url) → true (falla la petición), { body, type } (responde con ese contenido) o nada
      const r = intercept?.(p.request.url);
      if (r === true) send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' });
      else if (r?.body !== undefined) {
        send('Fetch.fulfillRequest', {
          requestId: p.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: r.type || 'text/javascript' }],
          body: Buffer.from(r.body).toString('base64'),
        });
      } else send('Fetch.continueRequest', { requestId: p.requestId });
    }
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  if (!serviceWorker) await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Page.enable');
  if (intercept) await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  if (mobile) {
    await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
    await send('Emulation.setDeviceMetricsOverride', { width: mobile.width, height: mobile.height, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`Error al evaluar «${expression.slice(0, 80)}»: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  const waitFor = async (expression, { timeout = 60000, every = 200, what = expression } = {}) => {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < timeout) {
      try { last = await evaluate(expression); if (last) return last; } catch (e) { last = e.message; }
      await sleep(every);
    }
    throw new Error(`Tiempo agotado esperando: ${what} (último valor: ${JSON.stringify(last)})`);
  };
  const goto = async (url) => {
    await send('Page.navigate', { url });
    await waitFor('document.readyState === "complete"', { timeout: 30000 });
  };
  const click = (selector) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('no existe ${selector}'); el.click(); return true; })()`);
  const screenshot = async (path) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(data, 'base64'));
  };
  return { send, evaluate, waitFor, goto, click, screenshot, problems, requests, close: () => browser.send('Target.closeTarget', { targetId }) };
}
