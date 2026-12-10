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

const server = await startServer({ dir: process.env.AG_DIR });
const base = server.url;
console.log(`Servidor: ${base}${process.env.AG_DIR ? ` (${process.env.AG_DIR})` : ''}`);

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
    await page.close();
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

  await test('sin datos del modelo: aviso claro', async () => {
    const page = await openPage(chrome.browser, { intercept: (u) => u.includes('/data/model.js') });
    await page.goto(base);
    await page.waitFor('!document.getElementById("fatal").hidden', { what: 'aviso de error' });
    const title = await page.evaluate('document.querySelector("#fatal h2").textContent');
    assert(/datos del modelo/.test(title), `título inesperado: ${title}`);
    await page.close();
  });

  await test('datos de otra versión del esquema: aviso claro', async () => {
    const page = await openPage(chrome.browser, {
      intercept: (u) => (u.includes('/data/model.js') ? { body: 'window.AG_DATA = { "meta": { "schema_version": 99 } };' } : null),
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
