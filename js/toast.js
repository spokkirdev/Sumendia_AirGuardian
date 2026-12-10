// Avisos breves en cola (misión cumplida, microclima nuevo, ayudas de cada modo).
import { $ } from './util.js';

const queue = [];
let busy = false;

/** Encola un aviso; kind = '' | 'leaf' | 'mission' (estilo). */
export function toast(msg, kind = '') {
  queue.push([msg, kind]);
  if (!busy) next();
}

function next() {
  const t = $('toast');
  if (!queue.length) { busy = false; t.hidden = true; return; }
  busy = true;
  const [msg, kind] = queue.shift();
  t.textContent = msg; t.className = kind; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; // reinicia la animación
  setTimeout(next, 2600);
}
