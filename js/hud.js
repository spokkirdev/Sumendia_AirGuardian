// HUD: lectura de PM2.5, banda, medidor, parámetros, avisos de extrapolación, delta, contador de
// microclimas y menú de calidad. Solo escribe en el DOM cuando el valor cambia.
import { bandOf, MAE, LEAVES, leafError } from './model.js';
import { FEATURES, outOfRange } from './features.js';
import { HUD_METER_MAX } from './config.js';
import { T } from './i18n/index.js';
import { Q, getChoice, setChoice } from './quality.js';
import { $, fmt } from './util.js';
import { toast } from './toast.js';

const rangeNote = (k, v) => (outOfRange(k, v) ? T.hud.extrapolates : T.hud.usual[k](FEATURES[k].range));

/** @param {{ store: object }} deps */
export function createHud({ store }) {
  let lastPm = null, lastLeaf = -1;
  const cache = { pm: null, fill: -1 };

  store.subscribe((S, { source, newLeaf }) => {
    const band = bandOf(S.pm);
    $('bandName').textContent = band.name;
    $('bandDot').style.background = band.color;
    $('reading').style.setProperty('--band', band.color);
    if (S.leaf !== lastLeaf) { // error típico del microclima actual
      lastLeaf = S.leaf;
      const e = leafError(S.leaf);
      $('maeValue').textContent = fmt(e.mae, 0);
      $('maeLabel').textContent = T.hud.maeLabel(e.local);
      $('maeBox').title = T.hud.maeTitle(e, MAE);
    }
    $('meterMark').style.left = `${Math.min(100, (S.pm / HUD_METER_MAX) * 100)}%`;
    $('vHour').textContent = T.hud.paramValue.hour(S.hour);
    $('vTemp').textContent = T.hud.paramValue.temp(S.temp);
    $('vIws').textContent = T.hud.paramValue.iws(S.iws);
    for (const [k, id] of [['temp', 'rTemp'], ['iws', 'rIws']]) {
      $(id).textContent = rangeNote(k, S[k]);
      $(id).classList.toggle('warn', outOfRange(k, S[k]));
    }
    if (lastPm !== null && Math.abs(lastPm - S.pm) > 0.05) {
      const d = S.pm - lastPm, el = $('delta');
      el.textContent = T.hud.delta(d);
      el.className = `hud-delta show ${d > 0 ? 'up' : 'down'}`;
      clearTimeout(el._t); el._t = setTimeout(() => (el.className = 'hud-delta'), 2600);
    }
    lastPm = S.pm;
    const n = store.discovered.size;
    $('leafCount').textContent = `${n}/${LEAVES.length}`;
    $('leafFill').style.width = `${(n / LEAVES.length) * 100}%`;
    if (newLeaf && source !== 'init' && source !== 'crisis') toast(T.toasts.newLeaf(n, LEAVES.length), 'leaf');
  });

  return {
    /** Cada fotograma: la cifra grande y el medidor siguen al valor suavizado. */
    frame(pm) {
      const pmR = Math.round(pm);
      if (pmR !== cache.pm) { cache.pm = pmR; $('pmValue').textContent = fmt(pmR); }
      const fill = Math.round(Math.min(100, (pm / HUD_METER_MAX) * 100) * 4) / 4;
      if (fill !== cache.fill) { cache.fill = fill; $('meterFill').style.clipPath = `inset(0 ${100 - fill}% 0 0 round 99px)`; }
    },
  };
}

/** Menú ⚙ de calidad gráfica. onOpen: al abrirlo (p. ej., soltar el ratón). */
export function createQualityMenu({ onOpen }) {
  let last = 0;
  function render() {
    const c = getChoice();
    document.querySelectorAll('#qualityMenu [data-q]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.q === c)));
    $('qualityNow').textContent = T.quality.now(T.quality.tiers[Q.tier], Q.fps, Q.scale, (Q.tier === 'low') !== Q.lambert);
  }
  $('qualityBtn').addEventListener('click', () => {
    const m = $('qualityMenu');
    m.hidden = !m.hidden;
    $('qualityBtn').setAttribute('aria-expanded', String(!m.hidden));
    if (!m.hidden) { onOpen(); render(); }
  });
  $('qualityMenu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (b) setChoice(b.dataset.q);
  });
  return {
    render,
    /** Con el menú abierto, refresca FPS y resolución una vez por segundo. */
    tick(time) { if (!$('qualityMenu').hidden && time - last > 1) { last = time; render(); } },
  };
}
