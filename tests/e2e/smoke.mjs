// Pruebas de extremo a extremo en Chrome sin interfaz (WebGL por software).
//
//   node tests/e2e/smoke.mjs            (o: npm-free, solo hace falta Node ≥ 22, uv y Chrome)
//   CHROME=/ruta/a/chrome node tests/e2e/smoke.mjs
//   AG_DIR=dist node tests/e2e/smoke.mjs   (prueba la versión compilada)
//   AG_SHOTS=1 node tests/e2e/smoke.mjs    (guarda capturas en tests/e2e/out/)
//
// Recorre lo que vería un directivo: periódico → modo guiado (todas las paradas) → modo inmersivo →
// simulación de crisis hasta el informe. Comprueba además los casos de fallo: sin WebGL, sin datos,
// pérdida del contexto gráfico, privacidad (ninguna petición a terceros) y la CSP.
import { mkdirSync } from 'node:fs';
import { startServer, launchChrome, openPage, sleep } from './cdp.mjs';

const SHOTS = process.env.AG_SHOTS ? new URL('./out/', import.meta.url) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shotPath = (name) => decodeURIComponent(new URL(`${name}.png`, SHOTS).pathname).replace(/^\/([A-Za-z]:)/, '$1');

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✔ ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  ✘ ${name}\n      ${e.message.split('\n').join('\n      ')}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const noProblems = (page, allow = []) => {
  const bad = page.problems.filter((p) => !allow.some((a) => a.test(p)));
  assert(bad.length === 0, `Errores en la página:\n${bad.join('\n')}`);
};

// carpeta servida: web/ (por defecto) o la versión compilada (AG_DIR=dist o --dir dist)
const argDir = process.argv.indexOf('--dir');
const DIR = process.env.AG_DIR || (argDir > 0 ? process.argv[argDir + 1] : undefined);
const server = await startServer({ dir: DIR });
const base = server.url;
console.log(`Servidor: ${base}${DIR ? ` (${DIR})` : ''}`);

let chrome;
try {
  chrome = await launchChrome();

  await test('recorrido completo: periódico, guiado, inmersivo y crisis', async () => {
    const page = await openPage(chrome.browser);
    await page.goto(`${base}?debug`);
    await page.waitFor('document.getElementById("leadTitle").textContent.length > 10', { what: 'titular del periódico' });
    await page.waitFor('window.__ag && document.getElementById("loading").classList.contains("done")', { timeout: 90000, what: 'laboratorio listo' });
    if (SHOTS) await page.screenshot(shotPath('01-periodico'));

    // modo guiado: todas las paradas
    await page.click('#modePick [data-mode="guided"]');
    await page.waitFor('__ag.mode === "guided" && !document.getElementById("panel").hidden', { what: 'modo guiado' });
    const stops = await page.evaluate('document.querySelectorAll("#guideSteps i").length');
    assert(stops >= 8, `se esperaban al menos 8 paradas y hay ${stops}`);
    for (let i = 0; i < stops; i++) {
      await page.evaluate(`__ag.go(${i}, true)`);
      const title = await page.evaluate('document.getElementById("panelTitle").textContent');
      assert(title.length > 0, `la parada ${i} no tiene título`);
      if (SHOTS) { await sleep(400); await page.screenshot(shotPath(`02-guiado-${i}`)); }
    }

    // cambiar parámetros: la estimación y el HUD siguen al árbol
    const before = await page.evaluate('__ag.state.pm');
    await page.evaluate('__ag.setParams({ hour: 22, temp: -4, iws: 0.9 })');
    const after = await page.evaluate('__ag.state.pm');
    assert(after > before, `la noche de invierno en calma debería subir la estimación (${before} → ${after})`);
    await page.waitFor(`document.getElementById("pmValue").textContent.replace(/\\D/g, "") == String(Math.round(${after}))`, { what: 'HUD con la nueva estimación' });

    // modo inmersivo
    await page.evaluate('__ag.setMode("free")');
    await page.waitFor('document.body.classList.contains("free") && document.getElementById("panel").hidden', { what: 'modo inmersivo' });
    if (SHOTS) await page.screenshot(shotPath('03-inmersivo'));

    // crisis completa: se mueve siempre la palanca de mayor efecto hasta estabilizar
    await page.evaluate('__ag.crisis().start()');
    for (let d = 0; d < 6; d++) {
      const phase = await page.waitFor('["decide", "summary"].includes(__ag.crisis().phase) && __ag.crisis().phase', { timeout: 90000, what: 'fase de decisión' });
      if (phase === 'summary') break;
      const lever = ['iws', 'temp', 'hour'][d % 3];
      await page.click(`[data-lever="${lever}"]`);
      await page.evaluate(`(() => { const s = document.getElementById("ccSlider"); s.value = ${lever === 'hour' ? 0.65 : 1}; s.dispatchEvent(new Event("input")); })()`);
      await page.click('#ccApply');
      await page.waitFor('__ag.crisis().phase !== "decide"', { what: 'decisión aplicada' });
    }
    await page.waitFor('__ag.crisis().phase === "summary" && !document.getElementById("crisisSummary").hidden', { timeout: 90000, what: 'informe de la crisis' });
    const kpis = await page.evaluate('document.querySelectorAll("#csKpis > div").length');
    assert(kpis === 5, `el informe debería tener 5 KPI y tiene ${kpis}`);
    if (SHOTS) await page.screenshot(shotPath('04-informe'));
    await page.click('#csGuided');
    await page.waitFor('!__ag.crisis().active && __ag.mode === "guided"', { what: 'vuelta al modo guiado' });

    noProblems(page);
    // privacidad: todo se sirve desde el propio sitio
    const external = page.requests.filter((u) => !u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:'));
    assert(external.length === 0, `peticiones a terceros:\n${external.join('\n')}`);
    if (DIR) {
      // versión compilada: todo recurso propio debe pedirse con su huella (?v=), o un módulo podría
      // cargarse dos veces (con y sin huella) y la caché mezclaría versiones
      const own = page.requests.filter((u) => u.startsWith(base) && /\.(js|css|woff2)(\?|$)/.test(u));
      const bare = own.filter((u) => !/\?v=[0-9a-f]{10}$/.test(u));
      assert(own.length > 20 && bare.length === 0, `recursos sin huella: ${bare.join(', ')}`);
    }
    await page.close();
  });

  await test('modo inmersivo: teclado, rueda, Esc, «Ir a» y barra de parámetros', async () => {
    const page = await openPage(chrome.browser);
    await page.goto(`${base}?debug`);
    await page.waitFor('window.__ag && document.getElementById("loading").classList.contains("done")', { timeout: 90000, what: 'laboratorio listo' });
    await page.evaluate('__ag.enter("free"); true');
    await page.waitFor('__ag.mode === "free" && document.getElementById("paperStage").hidden', { what: 'modo inmersivo' });
    const key = (type, code, key, vk) => page.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });

    // caminar: W mueve la cámara hacia delante (−Z) y al soltar se para
    await page.evaluate('__ag.view([0, 1.65, 2.5], [0, 1.65, -5]); true');
    const z0 = await page.evaluate('__ag.camera.position.z');
    await key('rawKeyDown', 'KeyW', 'w', 87);
    await page.waitFor(`__ag.camera.position.z < ${z0} - 0.4`, { what: 'avanzar con W' });
    await key('keyUp', 'KeyW', 'w', 87);

    // rueda sobre el reloj: +1 h
    await page.evaluate('__ag.view([-5.0, 1.8, -2.0], [-9, 2.55, -2.6]); true');
    const h0 = await page.evaluate('__ag.state.hour');
    const { w, h } = await page.evaluate('({ w: innerWidth, h: innerHeight })');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: w / 2, y: h / 2 });
    // el objeto apuntado se calcula en el bucle: el aviso «Clic: ajustar…» confirma que ya lo está
    await page.waitFor('!document.getElementById("prompt").hidden', { what: 'reloj apuntado' });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: w / 2, y: h / 2, deltaX: 0, deltaY: -120 });
    await page.waitFor(`__ag.state.hour === ${(h0 + 1) % 24}`, { what: 'rueda sobre el reloj' });

    // barra de parámetros → tarjeta; Esc la cierra
    await page.click('.hud-params [data-open="temp"]');
    await page.waitFor('!document.getElementById("panel").hidden', { what: 'tarjeta de temperatura' });
    assert(/Temperatura/.test(await page.evaluate('document.getElementById("panelTitle").textContent')), 'tarjeta equivocada');
    await key('rawKeyDown', 'Escape', 'Escape', 27);
    await key('keyUp', 'Escape', 'Escape', 27);
    await page.waitFor('document.getElementById("panel").hidden', { what: 'Esc cierra la tarjeta' });

    // «Ir a» → viaje de cámara hasta la corchera
    await page.evaluate('document.querySelector(".hud-travel").classList.add("open"); true');
    await page.click('.hud-travel [data-go="board"]');
    await page.waitFor('Math.hypot(__ag.camera.position.x - 4.3, __ag.camera.position.z - 1.4) < 0.05', { timeout: 30000, what: 'viaje a la corchera' });

    // lienzos: mirando por el ventanal, un cambio redibuja el LED (se ve) pero no la corchera (no se ve)
    await page.evaluate('__ag.view([0, 1.65, -0.6], [0, 2.6, -30]); true');
    await page.waitFor('!Object.values(__ag.boards.dirty).includes(true) || !__ag.boards.dirty.led', { what: 'lienzos al día' });
    const c0 = await page.evaluate('__ag.boards.draws.cork');
    await page.evaluate('__ag.setParams({ temp: 30 }, "panel"); true');
    await page.waitFor('!__ag.boards.dirty.led', { what: 'LED redibujado' });
    const c1 = await page.evaluate('({ n: __ag.boards.draws.cork, dirty: __ag.boards.dirty.cork })');
    assert(c1.n === c0 && c1.dirty, `la corchera no debería redibujarse fuera de la vista: ${JSON.stringify(c1)} (antes ${c0})`);
    await page.evaluate('__ag.view([4.3, 1.85, 1.4], [9, 2.4, 1.4]); true');
    await page.waitFor(`__ag.boards.draws.cork > ${c0} && !__ag.boards.dirty.cork`, { what: 'corchera redibujada al mirarla' });
    noProblems(page);
    await page.close();
  });

  await test('progreso: se guarda, sobrevive a recargar y se puede borrar', async () => {
    const page = await openPage(chrome.browser);
    const READY = 'window.__ag && document.getElementById("loading").classList.contains("done")';
    const open = async () => { await page.goto(`${base}?debug`); await page.waitFor(READY, { timeout: 90000, what: 'laboratorio listo' }); };
    await open();
    await page.evaluate('localStorage.removeItem("ag-progress"); true');
    await open();
    await page.evaluate('__ag.enter("free"); __ag.setParams({ iws: 300 }, "panel"); __ag.setParams({ hour: 3, temp: -5, iws: 0.9 }, "panel"); true');
    const read = '({ leaves: __ag.store.discovered.size, missions: document.getElementById("missionCount").textContent, hud: document.getElementById("leafCount").textContent })';
    const before = await page.evaluate(read);
    assert(before.leaves >= 3 && !before.missions.startsWith('0/'), `progreso inicial inesperado: ${JSON.stringify(before)}`);
    await open();
    const after = await page.evaluate(read);
    assert(JSON.stringify(after) === JSON.stringify(before), `no sobrevive a recargar: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    // borrar en dos pasos
    await page.evaluate('__ag.enter("free"); true');
    await page.waitFor('__ag.mode === "free"', { what: 'modo inmersivo' });
    await page.click('#progressReset');
    assert(await page.evaluate('document.getElementById("progressReset").classList.contains("armed") && __ag.store.discovered.size > 1'), 'el primer clic no debe borrar');
    await page.click('#progressReset');
    await page.waitFor('__ag.store.discovered.size === 1 && document.getElementById("missionCount").textContent.startsWith("0/")', { what: 'progreso borrado' });
    const stored = await page.evaluate('JSON.parse(localStorage.getItem("ag-progress") || "null")');
    assert(stored === null || (stored.done.length === 0 && stored.leaves.length <= 1), `almacenamiento sin borrar: ${JSON.stringify(stored)}`);
    noProblems(page);
    await page.close();
  });

  if (DIR) await test('sin conexión (versión compilada): funciona tras la primera visita', async () => {
    // servidor propio (otro origen, así el service worker no afecta al resto de pruebas) que se apaga
    const own = await startServer({ dir: DIR });
    const page = await openPage(chrome.browser, { serviceWorker: true });
    const READY = 'window.__ag && document.getElementById("loading").classList.contains("done")';
    try {
      await page.goto(`${own.url}?debug`);
      await page.waitFor(READY, { timeout: 90000, what: 'laboratorio listo' });
      await page.waitFor('navigator.serviceWorker.controller !== null', { timeout: 30000, what: 'service worker activo' });
      own.stop();
      let down = false;
      for (let i = 0; i < 50 && !down; i++) { down = await fetch(own.url).then(() => false, () => true); if (!down) await sleep(200); }
      assert(down, 'el servidor sigue respondiendo');
      await page.goto(`${own.url}?debug`);
      await page.waitFor(READY, { timeout: 90000, what: 'laboratorio sin conexión' });
      const st = await page.evaluate('({ fatal: !document.getElementById("fatal").hidden, lead: document.getElementById("leadTitle").textContent.length, pm: __ag.state.pm })');
      assert(!st.fatal && st.lead > 10 && st.pm > 0, `sin conexión no arranca: ${JSON.stringify(st)}`);
      await page.evaluate('__ag.enter("guided"); true');
      await page.waitFor('__ag.mode === "guided" && !document.getElementById("panel").hidden', { what: 'modo guiado sin conexión' });
      noProblems(page);
    } finally {
      own.stop();
      await page.close();
    }
  });

  await test('pérdida y recuperación del contexto WebGL', async () => {
    const page = await openPage(chrome.browser);
    await page.goto(`${base}?debug`);
    await page.waitFor('window.__ag && document.getElementById("loading").classList.contains("done")', { timeout: 90000, what: 'laboratorio listo' });
    await page.click('#modePick [data-mode="free"]');
    await page.waitFor('__ag.mode === "free"');
    await page.evaluate('window.__lose = __ag.fx.renderer.getContext().getExtension("WEBGL_lose_context"); __lose.loseContext(); true');
    await page.waitFor('!document.getElementById("glLost").hidden', { what: 'aviso de gráficos perdidos' });
    await page.evaluate('__lose.restoreContext(); true');
    await page.waitFor('document.getElementById("glLost").hidden', { what: 'aviso retirado al recuperar' });
    await page.evaluate('__ag.setParams({ iws: 200 })');
    await sleep(1500);
    noProblems(page, [/WebGL: CONTEXT_LOST_WEBGL/, /context lost/i]);
    await page.close();
  });

  await test('sin ?debug no se expone window.__ag', async () => {
    const page = await openPage(chrome.browser);
    await page.goto(base);
    await page.waitFor('document.getElementById("loading").classList.contains("done")', { timeout: 90000 });
    assert(await page.evaluate('typeof window.__ag') === 'undefined', 'window.__ag no debería existir');
    noProblems(page);
    await page.close();
  });

  await test('sin data/model.js: la fuente de datos usa model.json', async () => {
    const page = await openPage(chrome.browser, { intercept: (u) => /\/data\/model\.js(\?|$)/.test(u) });
    await page.goto(`${base}?debug`);
    await page.waitFor('window.__ag && document.getElementById("loading").classList.contains("done")', { timeout: 90000, what: 'laboratorio listo' });
    const st = await page.evaluate('({ fatal: !document.getElementById("fatal").hidden, rows: document.getElementById("paperRows").textContent, pm: __ag.state.pm })');
    assert(!st.fatal && /41/.test(st.rows) && st.pm > 0, `arranque con JSON incorrecto: ${JSON.stringify(st)}`);
    assert(page.requests.some((u) => u.endsWith('/data/model.json')), 'no se pidió model.json');
    page.problems.length = 0; // el fallo de carga de model.js es intencionado
    await page.close();
  });

  await test('sin datos del modelo: aviso claro', async () => {
    const page = await openPage(chrome.browser, { intercept: (u) => /\/data\/model\.(js|json)/.test(u) });
    await page.goto(base);
    await page.waitFor('!document.getElementById("fatal").hidden', { what: 'aviso de error' });
    const title = await page.evaluate('document.querySelector("#fatal h2").textContent');
    assert(/datos del modelo/.test(title), `título inesperado: ${title}`);
    await page.close();
  });

  await test('datos de otra versión del esquema: aviso claro', async () => {
    const page = await openPage(chrome.browser, {
      intercept: (u) => (/\/data\/model\.js(\?|$)/.test(u) ? { body: 'window.AG_DATA = { "meta": { "schema_version": 99 } };' } : null),
    });
    await page.goto(base);
    await page.waitFor('!document.getElementById("fatal").hidden', { what: 'aviso de datos incompatibles' });
    const detail = await page.evaluate('document.querySelector("#fatal code").textContent');
    assert(/versión de esquema 99/.test(detail), `detalle inesperado: ${detail}`);
    await page.close();
  });

  await test('móvil vertical: periódico y modo guiado', async () => {
    const page = await openPage(chrome.browser, { mobile: { width: 390, height: 844 } });
    await page.goto(`${base}?debug`);
    await page.waitFor('window.__ag && document.getElementById("loading").classList.contains("done")', { timeout: 90000 });
    assert(await page.evaluate('document.body.classList.contains("touch")'), 'debería detectarse pantalla táctil');
    await page.click('#modePick [data-mode="guided"]');
    await page.waitFor('__ag.mode === "guided"');
    await page.evaluate('__ag.go(1, true)');
    if (SHOTS) { await sleep(400); await page.screenshot(shotPath('05-movil-guiado')); }
    noProblems(page);
    await page.close();
  });
} finally {
  await chrome?.close();
}

// equipo sin WebGL: otro navegador con las API 3D desactivadas
try {
  chrome = await launchChrome({ webgl: false });
  await test('sin WebGL: el periódico funciona y el laboratorio se desactiva con un aviso', async () => {
    const page = await openPage(chrome.browser);
    await page.goto(base);
    await page.waitFor('!document.getElementById("fatal").hidden', { what: 'aviso sin WebGL' });
    assert(await page.evaluate('document.getElementById("fatal").classList.contains("soft")'), 'el aviso debería ser discreto');
    assert(await page.evaluate('[...document.querySelectorAll("[data-mode]")].every((b) => b.disabled)'), 'los botones de entrada deberían estar desactivados');
    assert(await page.evaluate('document.getElementById("leadTitle").textContent.length > 10'), 'el periódico debería estar pintado');
    if (SHOTS) await page.screenshot(shotPath('06-sin-webgl'));
    noProblems(page);
    await page.close();
  });
} finally {
  await chrome?.close();
  server.stop();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} pruebas superadas`);
process.exit(failed.length ? 1 : 0);
