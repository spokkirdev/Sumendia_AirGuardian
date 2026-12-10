// Tarjeta de ajuste y zoom. Doble uso: en modo inmersivo es un panel modal que se abre al usar un
// objeto; en modo guiado es una tarjeta fija abajo que acompaña al objeto destacado.
import { DATA, bandOf, LEAVES, leafError } from './model.js';
import { FEATURES, KEYS } from './features.js';
import { PRESETS as SCENARIOS } from './config.js';
import { T } from './i18n/index.js';
import { $, esc } from './util.js';
import { touch } from './touch.js';

/** Tarjetas de los parámetros: del registro de variables (features.js) y de los textos. */
export const PANELS = Object.fromEntries(KEYS.map((k) => {
  const f = FEATURES[k], tx = T.features[k];
  return [k, {
    kicker: tx.kicker, title: tx.long, desc: T.panels[k].desc, range: T.panels[k].range(f.range),
    toS: f.toS, fromS: f.fromS, step: f.step, ticks: f.ticks, zone: f.zone, show: T.hud.panelValue[k],
  }];
}));
const INFO_COLORS = { window: '#9fd3ff', board: '#f3b23a', tree: '#7fe8ff', alarm: '#ff4d4d', paper: '#ffffff' };
const PRESETS = SCENARIOS.map((p, i) => ({ n: T.presets[i], p }));

/**
 * @param {object} deps
 * @param {object} deps.store
 * @param {(id: string) => string} deps.colorOf  color del objeto
 * @param {(id: string) => string} deps.labelValue  valor actual de un objeto (chips del ventanal)
 * @param {() => string|null} deps.getMode
 * @param {object} deps.input  suspendLock/resumeLock/forgetLock
 * @param {{ board, tree, alarm, paper, goto, zoomed }} deps.actions  acciones de los objetos informativos
 * @param {(id: string) => HTMLCanvasElement} deps.zoomCanvas  canvas que se amplía (corchera o árbol)
 */
export function createPanel({ store, colorOf, labelValue, getMode, input, actions, zoomCanvas }) {
  const S = store.S;
  const slider = $('panelSlider');
  let param = null; // parámetro que muestra la tarjeta (hour/temp/iws) o null
  let info = null;  // objeto informativo que muestra la tarjeta (modo guiado o ventanal) o null
  let zoomed = null; // lienzo ampliado ('cork' | 'holo') o null

  // Objetos que no son parámetros: la tarjeta explica y ofrece una acción.
  const INFO = Object.fromEntries(Object.entries(T.info).map(([id, tx]) => [id, {
    color: INFO_COLORS[id], kicker: tx.kicker, title: tx.title,
    desc: typeof tx.desc === 'function' ? tx.desc(DATA.model.max_depth, LEAVES.length) : tx.desc,
    actions: actions[id] ? [[tx.action, actions[id]]] : undefined,
  }]));

  function fillCard({ color, kicker, title, desc, isParam }) {
    const p = $('panel');
    p.hidden = false;
    p.setAttribute('aria-modal', getMode() === 'guided' ? 'false' : 'true');
    p.style.setProperty('--c', color);
    $('panelKicker').textContent = kicker;
    $('panelTitle').textContent = title;
    $('panelDesc').textContent = desc;
    $('panelParam').hidden = !isParam;
    $('panelValue').hidden = !isParam;
    $('presets').hidden = !isParam;
    const card = p.querySelector('.panel-card');
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  }
  function openParam(id) {
    const cfg = PANELS[id];
    param = id; info = null;
    if (getMode() === 'free') input.suspendLock();
    fillCard({ color: colorOf(id), kicker: cfg.kicker, title: cfg.title, desc: cfg.desc, isParam: true });
    $('panelActions').hidden = true;
    $('panelRange').textContent = cfg.range;
    slider.step = cfg.step;
    const z = $('sliderZone');
    if (cfg.zone) { const a = cfg.toS(cfg.zone[0]), b = cfg.toS(cfg.zone[1]); z.hidden = false; z.style.left = `${a * 100}%`; z.style.width = `${(b - a) * 100}%`; }
    else z.hidden = true;
    $('sliderTicks').innerHTML = cfg.ticks.map(([s, l]) => `<span style="left:${s * 100}%">${esc(l)}</span>`).join('');
    $('presetList').innerHTML = PRESETS.map((p, i) => `<button data-preset="${i}">${esc(p.n)}</button>`).join('');
    sync();
    if (getMode() === 'free' && !touch.on) slider.focus({ preventScroll: true });
  }
  function openInfo(id) {
    const cfg = INFO[id];
    param = null; info = id;
    fillCard({ ...cfg, isParam: false });
    const acts = $('panelActions');
    acts.hidden = false;
    if (id === 'window') {
      // accesos directos a los parámetros, con su valor actual
      acts.innerHTML = KEYS.map((k) => `<button class="chip" data-goto="${k}" style="--c:${colorOf(k)}"><b>${esc(T.labels[k][1])}</b><span data-chip="${k}">${esc(labelValue(k))}</span></button>`).join('');
    } else {
      acts.innerHTML = cfg.actions.map(([t], i) => `<button class="cta small" data-act="${i}">${esc(t)} →</button>`).join('');
    }
    sync();
  }
  function sync() {
    if (param) {
      const cfg = PANELS[param];
      slider.value = cfg.toS(S[param]);
      $('panelValue').textContent = cfg.show(S[param]);
    }
    if (info === 'window') document.querySelectorAll('[data-chip]').forEach((el) => (el.textContent = labelValue(el.dataset.chip)));
    const band = bandOf(S.pm);
    $('panelPm').textContent = T.hud.live(S.pm, band.name, leafError(S.leaf).mae);
    $('panelPm').style.color = band.color;
  }
  function close(gesture = false) {
    if (getMode() === 'guided') return; // en modo guiado la tarjeta siempre acompaña al objeto
    $('panel').hidden = true; param = null; info = null;
    if (gesture) input.resumeLock(); else input.forgetLock();
  }

  // zoom de corchera / árbol
  function openZoom(id) {
    if (getMode() === 'free') input.suspendLock();
    const host = $('zoomHost');
    host.innerHTML = '';
    host.appendChild(zoomCanvas(id));
    $('zoomNote').textContent = T.zoom[id];
    $('zoom').hidden = false;
    zoomed = id === 'board' ? 'cork' : 'holo';
    actions.zoomed(id);
  }
  function closeZoom(gesture = false) {
    $('zoom').hidden = true; zoomed = null;
    if (gesture && getMode() === 'free' && input.wasLocked && $('panel').hidden) input.resumeLock();
  }

  store.subscribe(() => { if (!$('panel').hidden) sync(); });
  slider.addEventListener('input', () => store.setParams({ [param]: PANELS[param].fromS(Number(slider.value)) }, 'panel'));
  $('presetList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (b) store.setParams(PRESETS[b.dataset.preset].p, 'preset');
  });
  $('panelActions').addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]');
    if (g) return actions.goto(g.dataset.goto);
    const a = e.target.closest('[data-act]');
    if (a && info) INFO[info].actions[a.dataset.act][1]();
  });
  $('panelClose').addEventListener('click', () => close(true));
  $('panel').addEventListener('click', (e) => { if (e.target.id === 'panel') close(true); });
  $('zoomClose').addEventListener('click', () => closeZoom(true));
  $('zoom').addEventListener('click', (e) => { if (e.target.id === 'zoom') closeZoom(true); });

  return {
    /** Abre la tarjeta de un objeto: parámetro (deslizador) o informativo (acciones). */
    show(id) { if (PANELS[id]) openParam(id); else openInfo(id); },
    openParam,
    close,
    openZoom,
    closeZoom,
    /** Cierra todo sin gestos de ratón (cambio de modo, crisis). */
    hide() { $('panel').hidden = true; param = null; info = null; },
    get param() { return param; },
    get zoomOpen() { return !$('zoom').hidden; },
    /** Lienzo ampliado ('cork' | 'holo') mientras el zoom está abierto: se redibuja aunque no se vea. */
    get zoomed() { return $('zoom').hidden ? null : zoomed; },
    get open() { return !$('panel').hidden; },
  };
}
