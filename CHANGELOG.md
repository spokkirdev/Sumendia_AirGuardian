# Registro de cambios

Cambios visibles del proyecto, del más reciente al más antiguo, agrupados por entrega. El detalle técnico de cada cambio está en el registro de `CLAUDE.md` (§11). Las decisiones de fondo, en [`docs/adr/`](docs/adr/README.md).

Formato: **Añadido** (funciones nuevas) · **Cambiado** · **Corregido** · **Seguridad**.

## 2026-12-10 · Fase 5: producto

### Añadido
- **Error por microclima.** El HUD ya no muestra siempre el error medio global (±64): muestra el error típico del árbol en el microclima actual, medido en el periodo de prueba (de ±9,6 con un frente del noroeste a ±117,5 en una noche de invierno en calma). Al pasar el ratón se explica. También aparece en la tarjeta y en el holo-árbol. Si un microclima apenas tiene horas de prueba (menos de 30), se usa el global.
- **Progreso guardado.** Misiones, objetos ampliados y microclimas descubiertos se conservan al recargar. Se guardan solo en el navegador; «Borrar progreso» en el panel de misiones (con confirmación).
- **Funciona sin conexión** tras la primera visita (versión publicada): service worker que guarda la página, los módulos, las fuentes y los datos.
- `CHANGELOG.md` y registros de decisiones de arquitectura (`docs/adr/`).

### Cambiado
- Las pizarras y pantallas solo se redibujan cuando se ven (o están ampliadas): mirando por el ventanal, mover un parámetro ya no redibuja la corchera.
- Contrato de datos en la versión 2 (`model.leaf_error`).

## 2026-12-10 · Fase 4: arquitectura

### Cambiado
- El laboratorio se divide en módulos con una responsabilidad cada uno (estado, render, cámara, entrada, HUD, tarjeta, modo guiado, misiones, etiquetas). Mismo comportamiento.
- Si `data/model.js` no carga, la web arranca con `data/model.json`.
- **Versión para publicar** (`uv run tools/build.py` → `dist/`): huellas de contenido en todas las URL, para que tras publicar nadie mezcle archivos viejos y nuevos de la caché.

### Corregido
- `Esc` no cerraba la tarjeta de ajuste (el foco estaba en su deslizador).

## 2026-12-10 · Fase 3: contrato de datos

### Añadido
- Los datos del modelo declaran su versión y la huella del CSV de origen; la web los valida al arrancar y avisa si no son compatibles.
- Registro de variables, configuración de producto y todos los textos generados en archivos propios (`features.js`, `config.js`, `i18n/es.js`): base para añadir variables o traducir.

### Cambiado
- El antetítulo del periódico, la profundidad del árbol y la primera pregunta de la pizarra salen de los datos (antes estaban escritos a mano).

## 2026-12-10 · Fase 2: red de seguridad

### Añadido
- Pruebas automáticas (análisis reproducible, contrato y paridad Python ↔ JavaScript, seguridad, unitarias de JS y recorridos completos en Chrome), linters (ruff, Biome) y CI en GitHub Actions. `uv run tools/check.py --e2e` lo ejecuta todo.

### Corregido
- `analyze.py` generaba `model.js` con fin de línea de Windows (CRLF) y los datos dejaban de ser reproducibles entre sistemas.

## 2026-12-10 · Fase 1: blindaje

### Seguridad
- Fuentes alojadas en el propio sitio (adiós a Google Fonts), política de seguridad de contenidos (CSP), sin `referrer`, escapado de HTML, herramientas de depuración solo con `?debug`, servidor local con cabeceras de seguridad y sin listados.
- Integridad verificada del CSV descargado y de three.js.

### Corregido
- Sin WebGL, la página se quedaba colgada: ahora el periódico funciona y el laboratorio explica por qué no puede abrirse. Avisos claros si falta un archivo, y recuperación si el navegador reinicia la tarjeta gráfica.
- El audio de la simulación de crisis seguía sonando en segundo plano.
- `analyze.py` fallaba en Windows al escribir «≥» en la consola.

## 2026-12-09 · Laboratorio, crisis y móvil

### Añadido
- Laboratorio renovado con mobiliario, puerta y luces que siguen al cielo; modos **inmersivo** y **guiado**.
- **Botón rojo**: simulación de un episodio extremo con decisiones, celebración e informe.
- Calidad gráfica adaptable, controles táctiles y diseño para móvil y tableta; instalable como aplicación.
- Publicación en GitHub Pages.

## 2026-12-08 · Prototipo inicial

### Añadido
- Análisis (limpieza, patrones, árbol de profundidad 5, MAE frente a referencias) y web con periódico de portada, laboratorio 3D low poly, ventanal a Pekín, reloj, termómetro, acumulador eólico, corchera en directo, holo-árbol, misiones y certificado.
