// Misiones y certificado. Escucha los cambios del estado (store) y los objetos usados (zoom, crisis).
import { LEAVES } from './model.js';
import { MISSIONS as GOALS } from './config.js';
import { T } from './i18n/index.js';
import { $, esc } from './util.js';
import { toast } from './toast.js';

/**
 * @param {{ store: object, onAllDone: () => void }} deps
 *   onAllDone: se llama (con un pequeño retraso) al completar todas: muestra el certificado.
 */
export function createMissions({ store, onAllDone }) {
  const args = { blue: [GOALS.blueBelow], dark: [GOALS.darkAbove], leaves: [GOALS.leaves, LEAVES.length] };
  const list = Object.entries(T.missions).map(([id, [t, d]]) => ({ id, t, d: d(...(args[id] || [])) }));
  const done = new Set();
  const seen = new Set();

  function render() {
    $('missionList').innerHTML = list.map((m) => `<li class="${done.has(m.id) ? 'ok' : ''}"><i></i><span><b>${esc(m.t)}</b><small>${esc(m.d)}</small></span></li>`).join('');
    $('missionCount').textContent = `${done.size}/${list.length}`;
  }
  function complete(id) {
    if (done.has(id)) return;
    done.add(id);
    render();
    toast(T.toasts.mission(list.find((x) => x.id === id).t), 'mission');
    if (done.size === list.length) setTimeout(onAllDone, 1400);
  }
  function setCollapsed(collapsed) {
    $('missions').classList.toggle('collapsed', collapsed);
    $('missionToggle').setAttribute('aria-expanded', String(!collapsed));
  }

  store.subscribe((S, { source, refPm, onlyWind }) => {
    if (source === 'init' || source === 'crisis') return; // la crisis no regala misiones
    complete('touch');
    if (S.pm < GOALS.blueBelow) complete('blue');
    if (S.pm > GOALS.darkAbove) complete('dark');
    if (store.discovered.size >= GOALS.leaves) complete('leaves');
    if (onlyWind && refPm && S.pm <= refPm / 2) complete('wind');
  });
  $('missionToggle').addEventListener('click', () => setCollapsed(!$('missions').classList.contains('collapsed')));
  render();

  return {
    complete,
    setCollapsed,
    /** Un objeto ampliado (corchera o árbol): los dos completan «Analista». */
    seen(id) { seen.add(id); if (seen.has('board') && seen.has('tree')) complete('read'); },
  };
}
