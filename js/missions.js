// Misiones y certificado. Escucha los cambios del estado (store) y los objetos usados (zoom, crisis).
// El progreso lo guarda app.js (progress.js) cuando onChange avisa; «Borrar progreso» llama a onReset.
import { LEAVES } from './model.js';
import { MISSIONS as GOALS } from './config.js';
import { T } from './i18n/index.js';
import { $, esc } from './util.js';
import { toast } from './toast.js';

/** Ids de las misiones (para validar el progreso guardado). */
export const MISSION_IDS = Object.keys(T.missions);
export const SEEN_IDS = ['board', 'tree'];

/**
 * @param {object} deps
 * @param {object} deps.store
 * @param {() => void} deps.onAllDone  al completar todas (con un pequeño retraso): certificado
 * @param {{ done?: string[], seen?: string[] }} [deps.initial]  progreso guardado
 * @param {() => void} [deps.onChange]  misión cumplida u objeto ampliado (para guardar)
 * @param {() => void} [deps.onReset]  tras borrar el progreso desde el panel
 */
export function createMissions({ store, onAllDone, initial = {}, onChange = () => {}, onReset = () => {} }) {
  const args = { blue: [GOALS.blueBelow], dark: [GOALS.darkAbove], leaves: [GOALS.leaves, LEAVES.length] };
  const list = Object.entries(T.missions).map(([id, [t, d]]) => ({ id, t, d: d(...(args[id] || [])) }));
  const done = new Set(initial.done);
  const seen = new Set(initial.seen);

  function render() {
    $('missionList').innerHTML = list.map((m) => `<li class="${done.has(m.id) ? 'ok' : ''}"><i></i><span><b>${esc(m.t)}</b><small>${esc(m.d)}</small></span></li>`).join('');
    $('missionCount').textContent = `${done.size}/${list.length}`;
  }
  function complete(id) {
    if (done.has(id)) return;
    done.add(id);
    render();
    toast(T.toasts.mission(list.find((x) => x.id === id).t), 'mission');
    onChange();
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

  // «Borrar progreso» en dos pasos (el segundo clic confirma; a los 4 s vuelve a su estado)
  const resetBtn = $('progressReset');
  let armed = null;
  const disarm = () => { clearTimeout(armed); armed = null; resetBtn.textContent = T.progress.reset; resetBtn.classList.remove('armed'); };
  resetBtn.addEventListener('click', () => {
    if (!armed) {
      resetBtn.textContent = T.progress.confirm; resetBtn.classList.add('armed');
      armed = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    done.clear(); seen.clear();
    render();
    onReset();
    toast(T.progress.cleared);
  });
  disarm();
  render();

  return {
    complete,
    setCollapsed,
    /** Un objeto ampliado (corchera o árbol): los dos completan «Analista». */
    seen(id) {
      if (seen.has(id)) return;
      seen.add(id); onChange();
      if (seen.has('board') && seen.has('tree')) complete('read');
    },
    /** Lo que hay que guardar. */
    snapshot: () => ({ done, seen }),
  };
}
