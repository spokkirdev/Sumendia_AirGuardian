// Arranque defensivo. Script clásico que se ejecuta antes que los módulos, así que funciona aunque
// falle la carga de un módulo o de los datos. Se encarga de:
//   1. Comprobar si hay WebGL. Si no lo hay, el periódico sigue funcionando y el laboratorio se desactiva
//      con una explicación (antes la página se quedaba colgada sin decir nada).
//   2. Capturar los errores no controlados. Antes de que el laboratorio esté listo, muestran una pantalla
//      con la opción de recargar; después solo se registran (no se interrumpe al usuario).
//   3. Detectar archivos que no cargan (módulos, datos) y explicar cómo arreglarlo.
// Expone window.AG_BOOT: { webgl, gpu, ready(), fatal(kind, detail), errors[] }.
(function () {
  'use strict';

  var MESSAGES = {
    webgl: {
      title: 'Tu navegador no puede mostrar el laboratorio 3D',
      text: 'Puedes leer el periódico con los hallazgos del análisis. Para entrar al laboratorio, activa la aceleración por hardware del navegador o prueba con otro navegador o equipo.',
      soft: true,
    },
    data: {
      title: 'No se han podido cargar los datos del modelo',
      text: 'Falta el archivo de datos o no es compatible con esta versión de la web. Si estás en local, ejecuta «uv run analysis/analyze.py» y recarga.',
    },
    load: {
      title: 'No se ha podido cargar una parte de la aplicación',
      text: 'Comprueba la conexión y recarga la página. Si la abres con file://, usa un servidor local: «uv run serve.py».',
    },
    error: {
      title: 'Algo ha fallado al preparar el laboratorio',
      text: 'Recarga la página. Si el problema continúa, prueba con otro navegador.',
    },
  };

  var state = { ready: false, shown: null };
  var errors = [];

  // Un único contexto de prueba: dice si hay WebGL y qué GPU hay (quality.js lo usa para elegir el nivel).
  function probeWebGL() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, gpu: '' };
      var info = gl.getExtension('WEBGL_debug_renderer_info');
      var gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext(); // libera el contexto de prueba
      return { ok: true, gpu: gpu };
    } catch (_e) { return { ok: false, gpu: '' }; }
  }
  var probe = probeWebGL();

  function disableLab() {
    var btns = document.querySelectorAll('[data-mode]');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = true;
    var loading = document.getElementById('loading');
    if (loading) loading.classList.add('done');
  }

  function fatal(kind, detail) {
    var m = MESSAGES[kind] || MESSAGES.error;
    if (state.shown && !MESSAGES[state.shown].soft) return; // ya hay un error bloqueante a la vista
    state.shown = kind;
    function render() {
      var el = document.getElementById('fatal');
      if (!el) return;
      el.className = m.soft ? 'soft' : '';
      el.querySelector('h2').textContent = m.title;
      el.querySelector('p').textContent = m.text;
      var d = el.querySelector('code');
      d.textContent = detail ? String(detail).slice(0, 300) : '';
      d.hidden = !detail;
      el.hidden = false;
      el.querySelector('button').onclick = function () { location.reload(); };
      disableLab();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
    else render();
  }

  function record(kind, err) {
    var msg = err && (err.message || err.reason || String(err));
    errors.push({ kind: kind, message: msg, t: Date.now() });
    if (typeof console !== 'undefined') console.error('[Air Guardian]', kind, err);
    return msg;
  }

  // errores de ejecución y de carga de recursos (la fase de captura recibe los de <script> y <link>)
  addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.tagName === 'SCRIPT' || t.tagName === 'LINK')) {
      var src = t.src || t.href || '';
      record('load', src);
      // data/model.js tiene alternativa (data-source.js pide data/model.json): si también falla,
      // model.js lanza un error de datos y se avisa entonces.
      if (/data\/model\.js/.test(src)) return;
      if (!state.ready) fatal('load', src);
      return;
    }
    var msg = record('error', e.error || e.message);
    if (!state.ready) fatal(e.error && e.error.agKind ? e.error.agKind : 'error', msg);
  }, true);

  addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    var msg = record('rejection', r);
    if (!state.ready) fatal(r && r.agKind ? r.agKind : 'error', msg);
  });

  window.AG_BOOT = {
    webgl: probe.ok,
    gpu: probe.gpu,
    errors: errors,
    fatal: fatal,
    /** La aplicación lo llama cuando el laboratorio ya funciona: a partir de aquí los errores solo se registran. */
    ready: function () { state.ready = true; },
  };
})();
