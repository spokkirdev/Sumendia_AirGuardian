// Idioma de la interfaz. Hoy solo hay español; para añadir otro, crear i18n/<código>.js con las
// mismas claves que es.js y elegirlo aquí (por ejemplo, según <html lang> o una preferencia guardada).
import es from './es.js';

const LANGS = { es };
const lang = (globalThis.document?.documentElement.lang || 'es').slice(0, 2);

/** Textos del idioma activo (es.js si no hay traducción). */
export const T = LANGS[lang] || es;
