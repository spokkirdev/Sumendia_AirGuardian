// Detección de pantalla táctil. Se decide al arrancar (pointer: coarse) y se actualiza con el último
// puntero usado, para los equipos híbridos (portátil con pantalla táctil, tableta con ratón).
// Los textos con data-touch cambian a su versión táctil.

let on = matchMedia('(pointer: coarse)').matches;

function applyTexts() {
  document.querySelectorAll('[data-touch]').forEach((el) => {
    if (el.dataset.mouse === undefined) el.dataset.mouse = el.textContent;
    el.textContent = on ? el.dataset.touch : el.dataset.mouse;
  });
}

function set(t) {
  if (t === on) return;
  on = t;
  document.body.classList.toggle('touch', t);
  applyTexts();
}

/** Estado táctil vigente (solo lectura). */
export const touch = { get on() { return on; } };

export function initTouch() {
  document.body.classList.toggle('touch', on);
  applyTexts();
  addEventListener('pointerdown', (e) => set(e.pointerType !== 'mouse'), { capture: true, passive: true });
}
