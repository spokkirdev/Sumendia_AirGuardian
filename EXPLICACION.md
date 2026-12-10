# EXPLICACION.md · Cómo está construido Air Guardian

> **Para quién es este documento.** Para un ingeniero informático que conoce la programación, las estructuras de datos y la web "clásica", pero no necesariamente los gráficos 3D en tiempo real, la ciencia de datos o el rendimiento en navegadores. Cada concepto se explica la primera vez que aparece, sin rebajar el nivel técnico: hay fórmulas, flujos de datos, decisiones de diseño y sus alternativas.
>
> **Cómo usarlo con Claude (app o web).** Sube o pega este archivo al principio de una conversación y pide, por ejemplo: *"Explícame paso a paso qué pasa desde que muevo el deslizador del viento hasta que cambia la niebla de la ciudad"*, o *"Profundiza en la sección 6.4 (posprocesado) con ejemplos"*. Al final hay una lista de preguntas preparadas (sección 18). Si quieres respuestas sobre el código exacto, adjunta además el archivo concreto (`web/js/app.js`, `web/js/store.js`, etc.): este documento da el mapa y el código da el detalle.
>
> **Relación con los otros documentos.** `README.md` es la entrega del reto (cómo arrancar, hallazgo, MAE, limitaciones). `CLAUDE.md` es la memoria de trabajo del proyecto, densa y pensada para quien ya lo conoce. Este archivo es el **manual de arquitectura**: explica el *porqué* y el *cómo* de todo.

---

## Índice

1. [Qué es el proyecto, en una página](#1-qué-es-el-proyecto-en-una-página)
2. [Arquitectura general](#2-arquitectura-general)
3. [Tecnologías usadas y por qué](#3-tecnologías-usadas-y-por-qué)
4. [La parte de datos: del CSV al árbol de decisión](#4-la-parte-de-datos-del-csv-al-árbol-de-decisión)
5. [El contrato entre Python y JavaScript](#5-el-contrato-entre-python-y-javascript)
6. [Fundamentos de 3D en el navegador (lo necesario para entender el código)](#6-fundamentos-de-3d-en-el-navegador)
7. [Cómo arranca la web](#7-cómo-arranca-la-web)
8. [Módulo a módulo](#8-módulo-a-módulo)
9. [El bucle de render, fotograma a fotograma](#9-el-bucle-de-render-fotograma-a-fotograma)
10. [Flujos completos de principio a fin](#10-flujos-completos-de-principio-a-fin)
11. [La simulación de crisis por dentro](#11-la-simulación-de-crisis-por-dentro)
12. [Rendimiento y calidad adaptable](#12-rendimiento-y-calidad-adaptable)
13. [Interfaz, CSS y versión móvil](#13-interfaz-css-y-versión-móvil)
14. [Estado global y convenciones](#14-estado-global-y-convenciones)
15. [Ejecutar, depurar y probar](#15-ejecutar-depurar-y-probar)
16. [Control de versiones y despliegue](#16-control-de-versiones-y-despliegue)
17. [Decisiones de diseño, limitaciones y deuda técnica](#17-decisiones-de-diseño-limitaciones-y-deuda-técnica)
18. [Preguntas para profundizar con Claude](#18-preguntas-para-profundizar-con-claude)
19. [Glosario](#19-glosario)

---

## 1. Qué es el proyecto, en una página

**Air Guardian** es el prototipo de un reto *Data + UX*. La pregunta que responde es:

> ¿Cómo variaría el nivel estimado de PM2.5 en Pekín al cambiar la hora y las condiciones meteorológicas?

**PM2.5** son partículas en suspensión de menos de 2,5 micras; se miden en microgramos por metro cúbico (µg/m³). Más PM2.5 = aire más contaminado.

El proyecto tiene dos mitades muy distintas:

| Mitad | Lenguaje | Cuándo se ejecuta | Qué hace |
|---|---|---|---|
| **Análisis** (`analysis/analyze.py`) | Python (pandas, scikit-learn) | Una vez, *offline*, en el ordenador del desarrollador | Lee 43.824 horas de datos, calcula patrones, entrena un árbol de decisión y exporta todo a JSON |
| **Web** (`web/`) | HTML, CSS, JavaScript (Three.js) | En el navegador de cada usuario | Muestra un periódico con los patrones y un laboratorio 3D donde el usuario cambia hora, temperatura y viento, y ve cómo cambia la contaminación estimada en una ciudad virtual |

La experiencia de usuario tiene tres partes:

1. **Periódico de portada** ("El Observador del Aire"): los hallazgos del análisis como gráficos SVG.
2. **Laboratorio 3D low poly** con un gran ventanal a un Pekín esquemático. Tres objetos (reloj, termómetro, "acumulador eólico") son los tres parámetros del modelo. La niebla, el cielo, las partículas y la visibilidad de la ciudad **son la estimación del modelo**, no decoración. Se recorre en dos modos: **inmersivo** (primera persona libre) o **guiado** (objeto a objeto con flechas).
3. **Simulación de crisis** (botón rojo): un episodio extremo con alarma; el jugador mueve parámetros hasta bajar la estimación; celebración e informe final con gráficas.

Lo más importante desde el punto de vista técnico:

- **No hay servidor de aplicación ni base de datos.** La web es 100 % estática. El modelo de machine learning (un árbol de decisión) se exporta como JSON y **se ejecuta en el navegador**, en JavaScript, con un recorrido de árbol de 10 líneas.
- **No hay bundler (Webpack, Vite…) ni npm en la web.** Se usan módulos ES nativos del navegador y un *importmap*.
- **Todo número visible sale de los datos** (`model.json`). No hay cifras escritas a mano.
- **La calidad gráfica se adapta al dispositivo** (alta/media/baja) y la interfaz funciona en móvil, tableta y escritorio.

---

## 2. Arquitectura general

### 2.1 Diagrama de bloques

```
┌──────────────────────────── FASE OFFLINE (desarrollador) ─────────────────────────────┐
│                                                                                        │
│  data/PRSA_data_2010.1.1-2014.12.31.csv  (43.824 filas, 1 por hora, 2010–2014)         │
│            │                                                                           │
│            ▼                                                                           │
│  analysis/analyze.py  (uv run)                                                         │
│    load() ──► patterns() ──► train() ──► tree_to_json() ──► input_ranges()             │
│            │                                                                           │
│            ▼                                                                           │
│  web/data/model.json   y   web/data/model.js  (window.AG_DATA = {...})                 │
└────────────┬───────────────────────────────────────────────────────────────────────────┘
             │  (los archivos generados se versionan en git: la web no necesita Python)
             ▼
┌──────────────────────────── FASE ONLINE (navegador) ───────────────────────────────────┐
│                                                                                        │
│  index.html                                                                            │
│   ├─ <script type="importmap">           → "three" = vendor/three/build/three.min.js   │
│   ├─ <script src="js/boot.js">           → errores globales, sonda WebGL, avisos       │
│   ├─ <script src="data/model.js">        → window.AG_DATA (datos + árbol)              │
│   └─ <script type="module" src="js/main.js"> → periódico; si hay WebGL, import(app.js) │
│                                                                                        │
│  model.js ◄─ data-source.js (AG_DATA o model.json) + contract.js (validación)          │
│  app.js (compone el laboratorio; ver 8.9)                                              │
│   ├─ store.js     estado único y setParams; HUD, tarjeta y misiones se suscriben       │
│   ├─ view.js · rig.js · input.js   render, cámara en primera persona, entrada          │
│   ├─ hud.js · panel.js · guide.js · missions.js · labels.js   interfaz                 │
│   ├─ quality.js   nivel gráfico, regulador de FPS, fábrica de materiales               │
│   ├─ model.js     predictVector(), bandas, smogLevel(), escala de Iws                  │
│   ├─ newspaper.js portada con SVG                                                      │
│   ├─ city.js      Pekín 3D: cielo (shader), niebla, edificios, partículas, tráfico     │
│   ├─ lab.js       sala 3D, mobiliario horneado, luces, objetos interactivos            │
│   │    └─ boards.js  texturas dibujadas en <canvas> (corchera, árbol, LED, …)          │
│   ├─ fx.js        pase de posprocesado "silueta"                                       │
│   └─ crisis.js    simulación del botón rojo (estado, audio, partículas, informe)       │
│                                                                                        │
│  Three.js → WebGL → GPU                                                                │
└────────────────────────────────────────────────────────────────────────────────────────┘
             │
             ▼
   Servido por: serve.py (local, http.server de Python)  o  un hosting estático con la
   versión compilada de tools/build.py (dist/, con huellas de contenido; sección 16)
```

### 2.2 La idea arquitectónica central

El modelo es pequeño (63 nodos, 32 hojas) y **determinista**. En vez de montar una API (Flask/FastAPI) que reciba `hora, temperatura, viento` y devuelva la estimación, el árbol se serializa a JSON y se **reimplementa su inferencia en JavaScript**. Ventajas:

- Latencia cero: el usuario arrastra un deslizador y la estimación se recalcula 60 veces por segundo sin red.
- Despliegue trivial: cualquier hosting estático sirve.
- Reproducibilidad: el mismo JSON produce exactamente la misma estimación en Python y en JS (sección 5).

El coste es que hay que **mantener dos implementaciones** sincronizadas (el entrenamiento en Python y la inferencia en JS), pero la inferencia de un árbol es tan sencilla que el riesgo es mínimo.

### 2.3 Árbol de dependencias entre módulos JS

```
main.js ──► newspaper.js ──► model.js, util.js, i18n
        ──► touch.js
        ──► import('./app.js')   (dinámico, solo con WebGL)

model.js ──► data-source.js (loadData), contract.js (validate), config.js, i18n/index.js
features.js ──► model.js, config.js                    (registro de variables)
store.js ──► features.js                               (estado único; sin DOM ni three.js)
collision.js · progress.js · data-source.js            (sin dependencias)

app.js  ──► store.js, view.js, rig.js, input.js, hud.js, missions.js, labels.js, panel.js, guide.js, progress.js
        ──► city.js ──► quality.js, three
        ──► lab.js  ──► boards.js ──► model.js, i18n, three
                    ──► quality.js
        ──► crisis.js ──► model.js, features.js, config.js, i18n, quality.js, three
view.js ──► fx.js, quality.js, three/addons (EffectComposer, RenderPass, UnrealBloomPass, OutputPass)
rig.js  ──► collision.js, three          input.js ──► touch.js, three
hud.js · panel.js · missions.js · labels.js · guide.js ──► model/features/config/i18n, toast.js
```

```

No hay dependencias circulares. `app.js` es el único que conoce a todos; el resto recibe lo que necesita por parámetro (inyección de dependencias: `createPanel({...})`, `createInput({...})`, `createCrisis(ctx)` en la sección 11). Así cada módulo se puede leer, cambiar y probar por separado.

---

## 3. Tecnologías usadas y por qué

### 3.1 Lado Python

| Herramienta | Qué es | Para qué se usa aquí |
|---|---|---|
| **uv** | Gestor de proyectos y entornos de Python (de Astral), sustituto rápido de pip + venv + pyenv | `uv sync` crea `.venv` con las versiones exactas de `uv.lock`; `uv run script.py` ejecuta dentro de ese entorno sin activarlo |
| `pyproject.toml` | Estándar de metadatos de proyecto Python (PEP 621) | Declara `requires-python >= 3.12` y las dependencias `numpy`, `pandas`, `scikit-learn` |
| `uv.lock` | Archivo de bloqueo | Fija versiones exactas de todo el árbol de dependencias: cualquiera que haga `uv sync` obtiene el mismo entorno |
| `.python-version` | Archivo de una línea (`3.12`) | uv descarga e usa esa versión de Python |
| **pandas** | Librería de tablas (DataFrames) | Leer el CSV, limpiar, agrupar por hora/mes/tramos, percentiles |
| **NumPy** | Arrays numéricos | Histograma, operaciones vectorizadas |
| **scikit-learn** | Librería de machine learning clásico | `DecisionTreeRegressor`, `DummyRegressor`, métricas MAE y R² |

### 3.2 Lado web

| Tecnología | Qué es | Para qué se usa aquí |
|---|---|---|
| **HTML/CSS/JS sin framework** | — | Todo el DOM está en `index.html`; los módulos JS lo manipulan con `getElementById`. No hay React ni Vue: la interfaz es pequeña y el 3D domina |
| **Módulos ES nativos** (`<script type="module">`, `import`/`export`) | El sistema de módulos estándar del navegador | Cada archivo de `web/js/` es un módulo. Los navegadores no los cargan desde `file://` (por CORS), por eso hace falta un servidor HTTP incluso en local |
| **Import map** (`<script type="importmap">`) | Tabla que traduce nombres "desnudos" (`'three'`) a URLs | Permite escribir `import * as THREE from 'three'` como en Node, sin bundler |
| **Three.js r186** | Librería 3D sobre WebGL | Escena, cámara, mallas, materiales, luces, niebla, posprocesado. Incluida en `web/vendor/` (sin CDN) |
| **WebGL 2** | API del navegador para dibujar con la GPU (basada en OpenGL ES 3.0) | Lo usa Three.js por debajo |
| **GLSL** | Lenguaje de los *shaders* (programas que corren en la GPU) | Cielo (`city.js`) y contorno de la silueta (`fx.js`) son shaders propios |
| **Canvas 2D** | API de dibujo 2D del navegador | Texturas dinámicas (corchera, holo-árbol, LED, monitores) y el confeti |
| **SVG** | Gráficos vectoriales en el DOM | Gráficos del periódico y del informe de la crisis |
| **Web Audio API** | Síntesis y procesado de audio en el navegador | Sirenas, explosiones y fanfarria de la crisis, **sin archivos de sonido** |
| **Pointer Events / Pointer Lock** | APIs de entrada | Ratón, táctil y lápiz con un único modelo de eventos; captura del ratón en el modo inmersivo |
| **Web App Manifest** | JSON que describe la web como aplicación | Permite "instalarla" en el móvil o el escritorio (`manifest.webmanifest`) |
| **esbuild 0.25.0** (solo al actualizar three.js) | Empaquetador/minificador muy rápido | Genera `three.min.js` a partir del Three.js oficial; la receta exacta y las huellas están en `web/vendor/three/README.md` y `SHA256SUMS` |
| **Fuentes woff2 propias** | Tipografías alojadas en `web/fonts/` | Libre Franklin, Playfair Display, Source Serif 4, UnifrakturMaguntia, Caveat (de Google Fonts, licencia OFL). La web no hace ninguna petición a terceros: mejor privacidad (RGPD), CSP estricta y funciona sin conexión |
| **Content Security Policy** | Lista blanca de orígenes en `<meta http-equiv>` | Solo recursos propios; el importmap en línea se autoriza por su hash (`tools/csp.py`) |

### 3.3 Infraestructura

| Herramienta | Uso |
|---|---|
| `serve.py` | Servidor HTTP estático mínimo (módulo `http.server` de la librería estándar). Abre el navegador; con `--lan` escucha en la red local para probar desde el móvil |
| **git + GitHub** | Repositorio `spokkirdev/Sumendia_AirGuardian`, rama `main` |
| **GitHub Pages** | Hosting estático gratuito. Sirve la rama `gh-pages` (carpeta `web/`) o, con la CI, la versión compilada `dist/` (sección 16) |
| `tools/build.py` | «Compilación» sin bundler: copia `web/` en `dist/` con una huella de contenido en cada URL y un importmap que remapea todos los módulos (sección 16) |

---

## 4. La parte de datos: del CSV al árbol de decisión

### 4.1 El dataset

*Beijing PM2.5 Data* (Song Chen, UCI Machine Learning Repository, licencia CC BY 4.0). Una fila por hora entre el 1-1-2010 y el 31-12-2014, medida en la Embajada de EE. UU. en Pekín. Columnas relevantes:

| Columna | Significado | Uso |
|---|---|---|
| `year, month, day, hour` | Fecha y hora | Se combinan en `date` para ordenar cronológicamente |
| `pm2.5` | Concentración de PM2.5 (µg/m³) | **Variable objetivo** (lo que se predice) |
| `TEMP` | Temperatura (°C) | Entrada del modelo |
| `Iws` | *Cumulated wind speed* (m/s acumulados) | Entrada del modelo |
| `hour` | Hora del día (0–23) | Entrada del modelo |
| `DEWP, PRES, cbwd, Is, Ir` | Punto de rocío, presión, dirección del viento, horas de nieve/lluvia acumuladas | Solo se usan en patrones (correlaciones, dirección), no en el modelo, porque el enunciado fija las tres entradas |

**Iws merece explicación**, porque no es intuitivo: no es la velocidad del viento en ese instante, sino la **suma** de velocidades hora a hora mientras el viento sopla en la misma dirección; se reinicia cuando cambia la dirección. Un Iws alto significa "lleva mucho tiempo soplando el mismo viento", que es justo lo que limpia la ciudad. Por eso en el laboratorio se representa como un **depósito que se llena** (el "acumulador eólico").

### 4.2 El pipeline de `analyze.py`

```
ensure_csv()     ¿existe data/*.csv?  sí → usarlo
                                      no → descargar zip de UCI → si falla, un espejo en GitHub
load()           read_csv → dropna(subset=["pm2.5"])  (43.824 → 41.757 filas; se quitan 2.067)
                 → crea columna date → ordena por fecha
patterns()       agregados para el periódico y la corchera
train()          split cronológico 80/20 → árbol → métricas → baselines → muestra real vs predicho
tree_to_json()   nodos del árbol a una lista de dicts
input_ranges()   min, max y percentiles de TEMP e Iws (para la interfaz)
main()           escribe web/data/model.json y web/data/model.js
```

**¿Por qué solo `dropna`?** El enunciado lo pide así: "no hace falta más preprocesado". Además, un árbol de decisión no necesita normalizar ni escalar variables (solo compara con umbrales).

### 4.3 Patrones (`patterns()`)

Se calculan agregados que luego pintan el periódico y la corchera:

- `by_hour`: media, mediana, p25, p75 y n por hora (0–23).
- `by_temp`: igual, por tramos de 5 °C (`pd.cut`).
- `by_iws`: por tramos de Iws `[0,2,5,10,20,40,80,160,1000)` (tramos crecientes porque Iws tiene **cola larga**: la mayoría de horas tiene poco viento acumulado y unas pocas, muchísimo).
- `by_month`, `by_year`, `by_dir` (dirección del viento `cbwd`).
- `hour_season`: tabla hora × estación (pivot).
- `hist`: histograma con los cortes de la EPA.
- `spearman`: correlación de Spearman de cada variable con PM2.5. Se usa Spearman (por rangos) y no Pearson porque PM2.5 e Iws están muy sesgadas y Spearman es robusta a valores extremos y a relaciones monótonas no lineales.
- `headlines`: cifras para los titulares (media con calma Iws<5 = 120,9; con viento Iws≥50 = 41,1 → ×2,94; hora pico 1 h; mes peor febrero; récord 994 µg/m³ el 23-01-2012…).

### 4.4 El modelo: `DecisionTreeRegressor(max_depth=5)`

**Qué es un árbol de decisión de regresión.** Un árbol binario en el que cada nodo interno hace una pregunta del tipo *"¿Iws ≤ 13,8?"* (es, de hecho, la pregunta de la raíz de este árbol). Si la respuesta es sí, se va al hijo izquierdo; si no, al derecho. Cada **hoja** guarda un valor: la **media de PM2.5 de las horas de entrenamiento que acabaron en esa hoja**. Predecir = bajar desde la raíz respondiendo preguntas hasta una hoja y devolver su valor.

**Cómo se construye (entrenamiento).** De forma voraz (*greedy*): en cada nodo, scikit-learn prueba todas las variables y todos los umbrales posibles y elige la división que más reduce el **error cuadrático** (la varianza) dentro de los dos grupos resultantes. Repite recursivamente hasta `max_depth = 5`. Con profundidad 5 hay como mucho 2⁵ = 32 hojas; aquí salen exactamente **32 hojas** (63 nodos en total).

**Consecuencias que se ven en la interfaz:**
- La predicción es **escalonada**: dentro de una hoja, mover un parámetro no cambia nada; al cruzar un umbral, salta. La crisis lo muestra explícitamente ("Sin efecto: este cambio no cruza ningún umbral del modelo").
- El modelo solo puede devolver 32 valores distintos. El juego los llama **"microclimas"** y cuenta cuántos has descubierto.
- Las **importancias** (cuánto reduce el error cada variable en todas sus divisiones, normalizado) son: Iws 0,723 · TEMP 0,203 · hour 0,074. El viento es, con diferencia, la palanca más fuerte.

**Validación: split cronológico 80/20.** Las primeras 33.405 horas (2010-01-02 → 2014-01-14) entrenan; las últimas 8.352 (2014-01-14 → 2014-12-31) se usan para evaluar. **No se baraja** porque son series temporales: barajar mezclaría horas consecutivas (muy correlacionadas) entre train y test y daría un error optimista e irreal. Con el corte temporal se simula "entrenar con el pasado y predecir el futuro".

### 4.5 Métricas y cómo interpretarlas

| Métrica | Valor | Qué significa |
|---|---|---|
| **MAE** (error absoluto medio) en test | **64,22 µg/m³** | De media, la estimación se equivoca en ±64 µg/m³ |
| MAE en train | 61,44 | Parecido al de test: el árbol **no sobreajusta** (no memoriza) |
| **R²** en test | 0,146 | El modelo explica ~15 % de la variabilidad. Bajo: con tres variables no se puede predecir bien la contaminación |
| Baseline "media" | 69,52 | Predecir siempre la media de train |
| Baseline "mediana" | 65,66 | Predecir siempre la mediana de train |
| Baseline "media por hora" | 69,35 | Predecir la media histórica de esa hora |
| MAE por tramo real | 0–35: 67,2 · 35–75: 48,6 · 75–150: 26,1 · >150: 130,8 | Acierta mejor en valores medios; falla mucho en episodios extremos |

**Por qué hay baselines.** Un MAE de 64 no dice nada solo. Compararlo con estrategias triviales demuestra que el árbol aporta algo (64,2 frente a 69,5), pero poco. La web es honesta con esto: el HUD muestra "± 64 (MAE)" junto a cada estimación y el README lista las limitaciones.

### 4.6 Qué se exporta (`model.json`)

```jsonc
{
  "meta":     { "schema_version": 1, "generator": "analysis/analyze.py", "csv_sha256": "34da…", "libraries": {"scikit-learn": "1.9.1", ...} },
  "source":   { "dataset": "...", "rows_raw": 43824, "rows_clean": 41757, "from": "2010-01-02", ... },
  "ranges":   { "hour": {...}, "TEMP": {"min":-19,"max":42,"p1":-11,"p5":-7,"p50":14,"p95":30,"p99":34}, "Iws": {...} },
  "patterns": { "by_hour": [...], "by_temp": [...], "by_iws": [...], "by_month": [...], "hist": [...], "headlines": {...}, ... },
  "model": {
    "features": ["hour", "TEMP", "Iws"],
    "max_depth": 5, "n_leaves": 32,
    "nodes": [ {"f":2,"t":13.845,"l":1,"r":32,"v":98.83,"n":33405}, ... ],
    "importances": {"hour":0.074,"TEMP":0.203,"Iws":0.723},
    "split": {...}, "metrics": {...}, "scatter": [[real, predicho], ...],
    "leaf_error": { "9": {"n": 149, "mae": 117.5}, "54": {"n": 147, "mae": 9.6}, ... }   // error de prueba por hoja
  }
}
```

`leaf_error` (desde la versión 2 del esquema) guarda, para cada hoja, cuántas horas del periodo de prueba cayeron en ella y su MAE. Sirve para mostrar el **error típico del microclima actual** en lugar del MAE global: va de ±9,6 a ±117,5 µg/m³ según la hoja. Con menos de 30 horas de prueba (`config.LEAF_ERROR_MIN_HOURS`) la web usa el global (`leafError()` en `model.js`).

`meta` identifica el contrato: la **versión del esquema** (la web rechaza otra), la huella del CSV con el que se entrenó y las versiones de las bibliotecas. No lleva fecha a propósito: con los mismos datos, regenerar produce exactamente los mismos bytes.

Se escribe **dos veces**: `model.json` (JSON puro, legible) y `model.js` (`window.AG_DATA = {…};`). La web carga `model.js` con un `<script>` clásico. Motivo: así los datos están disponibles **de forma síncrona** antes de que se ejecute ningún módulo, sin `fetch` ni `await`. Ambos archivos son **generados**: nunca se editan a mano; se regeneran con `uv run analysis/analyze.py`.

---

## 5. El contrato entre Python y JavaScript

Cada nodo del árbol se serializa así:

| Campo | Significado |
|---|---|
| `f` | Índice de la variable en `features` (0 = hour, 1 = TEMP, 2 = Iws). **`-1` = hoja** |
| `t` | Umbral (*threshold*) de la pregunta. `null` en hojas |
| `l`, `r` | Índices de los hijos izquierdo y derecho en el array `nodes` (`-1` en hojas) |
| `v` | Valor medio de PM2.5 en ese nodo (en las hojas, la predicción) |
| `n` | Número de horas de entrenamiento que pasan por ese nodo |

La inferencia en JS (`web/js/model.js`):

```js
export function predictVector(x) {          // x en el orden de DATA.model.features
  const path = [0];
  let i = 0;
  while (NODES[i].f !== -1) {
    i = x[NODES[i].f] <= NODES[i].t ? NODES[i].l : NODES[i].r;   // misma regla que scikit-learn
    path.push(i);
  }
  return { value: NODES[i].v, leaf: i, path, n: NODES[i].n };
}
```

**La regla `x <= umbral → izquierda` es exactamente la de scikit-learn**, así que la estimación web coincide con la de Python. Se devuelve también el **camino** (`path`), que el holo-árbol usa para iluminar las ramas recorridas, y la **hoja**, que alimenta el contador de microclimas.

`predictPath(hora, temp, viento)` y `predict(...)` son atajos posicionales; el resto de la web usa `predictState(S)` de `features.js`, que ordena los valores según `DATA.model.features` (el orden lo pone el modelo, no el código).

**Si algún día cambian las variables o el formato de los nodos, hay que tocar los dos lados** (`tree_to_json` en Python y `predictVector` en JS) y subir la versión del esquema.

### 5.1 Versión del esquema y validación al arrancar

`analyze.py` declara `SCHEMA_VERSION` y `web/js/contract.js` declara la misma `SCHEMA_VERSION` y las variables que la web sabe representar (`SUPPORTED_FEATURES`). Al cargar, `model.js` llama a `validate(DATA)`, que comprueba la versión, las claves de primer nivel, las variables, la forma de cada nodo (hijos dentro del array y siempre posteriores al padre, así que no puede haber ciclos), los rangos y el MAE. Si algo falla, lanza un error con `agKind = 'data'` y `boot.js` muestra el aviso «datos incompatibles» con la lista de problemas, en vez de una escena rota a medias.

Hay dos redes de seguridad que vigilan que los dos lados no se separen: una prueba de pytest lee `contract.js` y exige que su versión y sus variables coincidan con las de `analyze.py`, y una prueba E2E sirve un `model.js` con `schema_version: 99` y espera el aviso.

**Historial:** v1 (fase 3) introdujo `meta`; v2 (fase 5), `model.leaf_error`, que `validate` exige para cada hoja.

**Cuándo subir la versión:** cuando cambie algo que lee el frontend (renombrar o quitar claves, cambiar el formato de los nodos, cambiar las variables). Añadir claves nuevas que la web no usa no lo exige.

### 5.2 Registro de variables, configuración y textos

Tres módulos sacan del código lo que antes estaba repetido en varios sitios:

| Módulo | Qué contiene | Quién lo usa |
|---|---|---|
| `features.js` | Una entrada por variable (`hour`, `temp`, `iws`): columna del modelo, límites, escala del deslizador (`toS`/`fromS`), marcas, franja habitual, icono, paso de la rueda. Además `KEYS` (orden del modelo), `clampFeature`, `outOfRange`, `importance` y `predictState` | Tarjeta de ajuste, `setParams`, HUD, rueda, crisis |
| `config.js` | Constantes de producto: estado inicial, rango de Iws en la interfaz, curva del smog (`SMOG`), escala del medidor del HUD, umbrales de las misiones, escenarios rápidos y parámetros de la crisis | `model.js`, `app.js`, `crisis.js` |
| `i18n/es.js` (vía `i18n/index.js`, que exporta `T`) | **Todos los textos** de la interfaz generada por JS: etiquetas, tarjetas, misiones, avisos, HUD, crisis, pizarras y periódico. Las frases con cifras son funciones que reciben los valores y los formatean, así que las cifras siguen saliendo de `DATA` | Todos los módulos de interfaz |

Así, **añadir una variable** (por ejemplo, la humedad) es: añadirla a `FEATURES` en `analyze.py` y a `SUPPORTED_FEATURES` en `contract.js` (subiendo `SCHEMA_VERSION` en los dos), registrarla en `features.js`, poner sus textos en `i18n/es.js` y, si tiene objeto 3D, crearlo en `lab.js`. **Traducir** la web es copiar `i18n/es.js` a otro idioma y registrarlo en `i18n/index.js` (el HTML estático de `index.html` también tiene textos: quedan pendientes de pasar a `i18n`).

Otras utilidades de `model.js`:

- `BANDS`: escala de colores con los cortes de la EPA (Aire limpio ≤12, Moderado ≤35,4, Elevado ≤55,4, Alto ≤150,4, Muy alto ≤250,4, Extremo). Solo es una escala de referencia visual, **no una alerta sanitaria**.
- `smogLevel(pm) = clamp((pm − 15) / 170, 0, 1)^0,9`: convierte la estimación en un número entre 0 (cielo limpio) y 1 (la peor niebla). **Es el puente entre el modelo y el aspecto visual**: casi todo lo atmosférico depende de este número.
- Escala logarítmica de Iws para los deslizadores: `iwsFromSlider(s) = 0,45 · (400/0,45)^s`. Como Iws va de 0,45 a 565 y la mayoría de valores está por debajo de 10, un deslizador lineal dejaría casi todo el recorrido útil en el primer 2 %. Con escala log, cada tramo del deslizador cubre un factor multiplicativo constante.
- `curveHour/curveTemp/curveIws`: evalúan el modelo variando una sola variable (curvas de dependencia parcial) para la corchera y los monitores.
- `ruleFor(path)`: traduce el camino del árbol a una regla legible ("Viento acum. ≤ 13,8 · Temp. ≤ 2 °C…").

---

## 6. Fundamentos de 3D en el navegador

Esta sección explica los conceptos de gráficos en tiempo real que el código da por supuestos. Si ya los conoces, salta a la sección 7.

### 6.1 La escena y el grafo de escena

Three.js organiza todo en un **árbol de objetos** (`Object3D`): la `Scene` es la raíz; cuelgan de ella grupos (`Group`), mallas (`Mesh`), luces, etc. Cada nodo tiene posición, rotación y escala **relativas a su padre**; Three.js multiplica las matrices de transformación por el árbol para obtener la posición en el mundo (`matrixWorld`). En este proyecto:

```
Scene
├── grupo ciudad (city.js): cielo, suelo, montañas, calles, edificios, landmarks, árboles, coches, farolas,
│                           partículas, bruma, efectos de crisis
├── sun (DirectionalLight) y hemi (HemisphereLight)        ← luces exteriores
├── grupo laboratorio (lab.js)
│   ├── malla(s) horneada(s) de lo estático (una por material)
│   ├── suelo, cristal, luces del techo, luz del ventanal
│   └── grupos interactivos: reloj, termómetro, acumulador, corchera, holo-árbol, periódico, botón rojo
└── fuegos artificiales (crisis.js)
```

### 6.2 Malla = geometría + material

Un `Mesh` combina:
- **Geometría** (`BufferGeometry`): arrays de vértices (`position`), normales (`normal`, hacia dónde mira cada cara, necesaria para la iluminación), coordenadas de textura (`uv`) y opcionalmente colores por vértice (`color`).
- **Material**: cómo se colorea. Tipos usados:
  - `MeshStandardMaterial`: PBR (*physically based rendering*), con rugosidad y metalicidad. Realista pero caro por píxel.
  - `MeshLambertMaterial`: modelo de iluminación difusa simple. Mucho más barato. Se usa en calidad baja.
  - `MeshBasicMaterial`: sin iluminación (color plano). Para pantallas, letreros, luces emisivas.
  - `PointsMaterial`: para nubes de puntos (partículas).
  - `ShaderMaterial`: GLSL escrito a mano (el cielo).

**Flat shading** (`flatShading: true`): cada triángulo se ilumina con una sola normal, por eso se ven las caras planas. Es la base de la estética *low poly*.

**Emisivo** (`emissive`): color que el material "emite" aunque no le dé la luz. Con el *bloom* (6.4) parece que brilla. El proyecto usa emisivos en lugar de luces reales siempre que puede, porque son casi gratis.

### 6.3 Llamadas de dibujo (*draw calls*) y por qué importan

Para cada malla visible, la CPU tiene que decirle a la GPU: "usa este shader, estos buffers, estas texturas, estas uniformes, dibuja". Cada una es una **draw call**. La GPU dibuja millones de triángulos sin problema, pero cientos de draw calls saturan la CPU y el driver, sobre todo en móviles. Por eso el proyecto:

- **Hornea** (*bake*) el mobiliario estático: fusiona cientos de piezas en una malla por material (sección 8.4).
- **Fusiona** la ciudad: todos los edificios son una única malla con color por vértice; montañas y calles también.
- **Instancia** los árboles (`InstancedMesh`): 600 árboles = 1 draw call, porque la GPU dibuja la misma geometría con 600 matrices distintas.
- Dibuja coches, farolas y partículas como **`Points`**: miles de sprites en una sola llamada.

### 6.4 El pipeline de imagen: render → posprocesado → pantalla

1. **Render**: Three.js recorre la escena, descarta lo que queda fuera del campo de visión (*frustum culling*) y dibuja cada malla. Por cada píxel, el *fragment shader* calcula el color sumando la contribución de cada luz.
2. **Posprocesado** (con `EffectComposer`): en vez de dibujar directamente en pantalla, se dibuja en una textura intermedia (*render target*) y se le aplican efectos a pantalla completa:
   - `RenderPass`: el render normal.
   - `SilhouettePass` (propio, `fx.js`): contorno luminoso del objeto destacado.
   - `UnrealBloomPass`: **bloom**, el halo de luz alrededor de lo muy brillante. Extrae los píxeles por encima de un umbral (0,95), los desenfoca a varias resoluciones y los suma a la imagen.
   - `OutputPass`: aplica el *tone mapping* y la conversión de espacio de color, y escribe en pantalla.
3. **Tone mapping (ACES Filmic)**: los cálculos de luz producen valores mayores que 1 (HDR); el tone mapping los comprime a 0–1 de forma "cinematográfica" sin quemar los blancos. Exposición: 0,92.
4. **Espacio de color**: las texturas y colores se definen en sRGB pero la iluminación se calcula en espacio lineal; Three.js convierte en los dos sentidos.

En calidad baja **no hay posprocesado**: se llama a `renderer.render(scene, camera)` directamente y Three.js aplica el tone mapping dentro de los shaders de cada material.

### 6.5 Luces y su coste

Cada luz añade trabajo **a cada píxel de cada material iluminado**. Las `PointLight` (luz que irradia desde un punto) son las caras. El proyecto tiene: 1 ambiental, 4 puntuales de techo, 1 direccional del ventanal, 6 puntuales "de acento" (una por objeto interactivo, salvo el botón rojo), y fuera, 1 direccional (sol) y 1 hemisférica. En calidad baja se apagan las 6 de acento. **No hay sombras reales** (son carísimas): se simulan con "manchas" difusas bajo los muebles (*contact shadows*).

Detalle importante: si cambia el **número** de luces visibles, Three.js tiene que **recompilar los shaders** (el número de luces está escrito en el código GLSL). Por eso apagar las luces de acento provoca un pequeño tirón puntual; no se hace en cada fotograma.

### 6.6 Niebla, cielo y partículas

- **Niebla exponencial** (`FogExp2`): cada píxel se mezcla con el color de la niebla según `1 − e^(−(densidad·distancia)²)`. La **densidad depende de la estimación**: `0,0005 + smog^1,2 · 0,0042`. Con mucha contaminación, las montañas (a ~900 m) desaparecen. Es la traducción más directa "modelo → visibilidad".
- **Cielo**: una esfera enorme vista desde dentro con un `ShaderMaterial`: degradado horizonte→cénit, disco y halo del sol (`pow(dot(dir, sol), 900)`), estrellas pseudoaleatorias (*hash* sobre la dirección). Los colores se calculan en JS cada fotograma según hora, smog y alerta, y se pasan como **uniformes** (variables globales del shader).
- **Partículas de PM2.5**: 5.000 puntos con textura de punto difuso. Cuántos se dibujan, su opacidad, tamaño y color dependen del smog; la deriva horizontal depende del viento.

### 6.7 Texturas dinámicas con Canvas 2D

Para pizarras, monitores y letreros se dibuja en un `<canvas>` 2D normal (texto, líneas, barras) y se envuelve en una `CanvasTexture`. Cuando cambia el contenido se marca `texture.needsUpdate = true` y Three.js vuelve a subir la imagen a la GPU. Subir una textura de 2048×1280 cuesta, así que se limita la frecuencia de redibujado (0,16–0,4 s según la calidad).

### 6.8 Raycasting (saber qué objeto señalas)

Para saber qué objeto hay bajo el ratón (o en el centro de la pantalla con el ratón capturado), se lanza un **rayo** desde la cámara a través de ese punto y se calcula con qué triángulos intersecta (`Raycaster`). Solo se prueba contra las mallas interactivas (`pickables`) y hasta 9 m, para que sea barato.

### 6.9 Pixel ratio

Las pantallas modernas tienen más píxeles físicos que "píxeles CSS" (`devicePixelRatio` = 2 o 3 en móviles). Renderizar a resolución física completa en un móvil con DPR 3 significa 9 veces más píxeles que a DPR 1. El proyecto limita el pixel ratio por nivel (1,75 / 1,25 / 1) y lo multiplica por una escala dinámica (sección 12).

---

## 7. Cómo arranca la web

### 7.1 Orden de carga de `index.html`

1. `<head>`: metadatos de viewport (`viewport-fit=cover` para móviles con notch), **CSP**, manifiesto, precarga de dos fuentes, `fonts.css`, `style.css`, `modulepreload` de Three.js (empieza a descargarlo cuanto antes) y el **import map** (en una sola línea: su hash no cambia con el fin de línea).
2. `<body>`: todo el DOM ya existe desde el principio: `<canvas id="scene">`, HUD, menús, crisis, panel, zoom, certificado, periódico, botones de entrada, el indicador de carga y los avisos de error (`#fatal`, `#glLost`). Lo que no se ve está con `hidden`.
3. `<script src="js/boot.js">` (clásico): prueba WebGL una vez, instala los manejadores globales de errores y define `window.AG_BOOT`. Al ser clásico, funciona aunque falle la carga de un módulo.
4. `<script src="data/model.js">` (clásico, síncrono) → `window.AG_DATA`.
5. `<script type="module" src="js/main.js">` → punto de entrada (los módulos se ejecutan diferidos, tras parsear el HTML).

### 7.2 Secuencia de arranque (`main.js` y `app.js`)

```
main.js
1. Detección táctil (body.touch) y textos alternativos (data-touch)          (touch.js)
2. renderNewspaper()                      → el periódico se ve inmediatamente
3. ¿Hay WebGL? (AG_BOOT.webgl)
     no → AG_BOOT.fatal('webgl'): aviso discreto y botones de entrada desactivados; fin
     sí → import('./app.js')               (el laboratorio se carga mientras se lee)

model.js (al importarlo, antes que cualquier otro módulo que use DATA)
   loadData(): window.AG_DATA (lo normal) o, si data/model.js no cargó, fetch('data/model.json')
   validate(): versión del esquema, claves, variables, nodos… → si falla, error agKind='data'
   (espera de nivel superior: los módulos que importan DATA esperan a tenerlo)

app.js
3. createStore(INITIAL)                   → estado único S y setParams
   createView(canvas)                     → WebGLRenderer, escena, cámara y composer:
                                            RenderPass → SilhouettePass → UnrealBloomPass → OutputPass
                                            (si falla, agKind='webgl' y boot.js avisa)
   createRig, createHud, createMissions, createInput, createPanel, createGuide
   (cada módulo se suscribe al estado o recibe por parámetro lo que necesita)
4. applyQuality()                         → pixel ratio, bloom, clases CSS…
6. Espera a las fuentes (máx. 2,5 s)      → las texturas canvas usan Caveat y Libre Franklin
7. ready = fontsReady.then(() => {
     city   = buildCity(scene)
     labApi = buildLab(scene)
     labels = createLabels(...); pickables = …
     crisis = createCrisis({...})
     applyQuality(); store.setParams({}, 'init')
     view.warmUp(): compila shaders mientras el usuario lee el periódico
     quita el indicador de carga
     requestAnimationFrame(loop)          → arranca el bucle de render
     AG_BOOT.ready()                      → desde aquí, los errores solo se registran
   })
8. Al pulsar "Experiencia inmersiva/guiada" → enterLab(modo)
     (si el laboratorio no está listo, espera a `ready`)
```

¿Qué pasa si algo falla? Antes de `AG_BOOT.ready()`, cualquier error no controlado (o un archivo que no carga) muestra un aviso con «Recargar» en lugar de dejar la página colgada. Después, se registra en consola y en `AG_BOOT.errors` sin interrumpir. Si el navegador pierde el contexto WebGL (suspensión, cambio de GPU), app.js pausa el bucle y muestra `#glLost` hasta que vuelve.

¿Por qué esperar a las fuentes? Porque las texturas de canvas se dibujan con esas tipografías; si se dibujan antes de que carguen, salen con la fuente por defecto y no se redibujarían.

¿Por qué compilar shaders por adelantado? Compilar un shader la primera vez que se dibuja un material puede congelar la página cientos de milisegundos. Si se hace mientras el usuario lee el periódico, la entrada al laboratorio es fluida. Si el navegador soporta `KHR_parallel_shader_compile`, se usa `compileAsync` (no bloquea); si no, `compile` síncrono.

---

## 8. Módulo a módulo

Tamaño aproximado: `crisis.js` 760 líneas, `lab.js` 680, `city.js` 510, `boards.js` 490, `app.js` 340, `input.js` 160, `panel.js` 150, `newspaper.js` 150, `quality.js` 125, `model.js` 95, `rig.js` 90, `view.js` 90, `guide.js` 90, `fx.js` 85, `hud.js` 80, y el resto (estado, registro, configuración, contrato, utilidades) por debajo de 65. `style.css` 720, `index.html` 350.

### 8.1 `model.js` — el modelo en el navegador

Visto en la sección 5. Es el único módulo que lee `window.AG_DATA` directamente, y lo valida contra el contrato antes de exportarlo; el resto importa `DATA` desde aquí. Los nombres de las bandas vienen de `i18n` y la curva del smog y el rango de Iws, de `config.js`.

### 8.2 `newspaper.js` — la portada

Genera el periódico con cadenas de texto SVG (funciones `hbars`, `vbars`, `hourLine`…) a partir de `DATA.patterns`. Titulares, cuerpo y cifras se construyen con plantillas de texto y `toLocaleString('es-ES')`. Todo el texto variable pasa por `esc()` para escapar HTML. Animación de entrada CSS (`spinIn`, el periódico "girando" como en las películas), desactivada con `prefers-reduced-motion`.

### 8.3 `city.js` — Pekín

`buildCity(scene)` construye y devuelve `{ setState, setFx, update, sunLight, outside, billboard }`.

**Construcción (una vez):**
- Generador pseudoaleatorio **determinista** (`mulberry32(2014)`): la ciudad es siempre la misma en todos los navegadores. Importante: al refactorizar hay que mantener el **orden de las llamadas a `rand()`**, o la ciudad cambia.
- Cielo (shader, 6.6), suelo, **26 montañas fusionadas en una malla** con color por vértice, **calles fusionadas**.
- Edificios: rejilla de manzanas; altura mayor cerca de un "distrito central". Cada edificio es una caja con UV escaladas para que la textura de ventanas se repita cada 4 m. **Todos fusionados en una sola malla**. La textura de ventanas es un canvas 128×128 usado como `emissiveMap`: de noche las ventanas brillan.
- Landmarks inspirados en Pekín (Templo del Cielo, sala de palacio, pagoda, torre en bucle, torre aguja, rascacielos con cintura), también fusionados.
- 600 árboles instanciados, 700 coches (`Points` con color por sentido), farolas (`Points`), 5.000 partículas, 6 capas de bruma (planos semitransparentes con degradado).
- Efectos de crisis (ocultos fuera de ella): balizas en azoteas, reflectores, cartel holográfico (canvas 1024×300).

**Actualización (cada fotograma, `update(dt, time)`):**
1. Posición del sol según la hora: ángulo `a = (hora − 6)/12 · π` (amanecer 6 h, ocaso 18 h); `day` = factor día/noche suave.
2. Colores del cielo: interpolación entre 4 paletas (día limpio, día con smog, noche limpia, noche con smog) más tono de atardecer y, en crisis, rojo pulsante.
3. Niebla: color del horizonte y densidad según smog.
4. Intensidad del sol y de la luz hemisférica; `outside` (lo que el laboratorio usa para su luz del ventanal).
5. Ventanas, farolas, coches: más brillantes de noche.
6. Partículas: cuántas (`smog · Q.particles`), opacidad, tamaño, color y deriva con el viento (bucle JS sobre el array de posiciones y `needsUpdate`).
7. Bruma, tráfico y efectos de crisis.

`setState({smog, hour, wind})` recibe valores **ya suavizados** desde el bucle de `app.js` (sección 9).

### 8.4 `lab.js` — el laboratorio

`buildLab(scene)` devuelve `{ lab, interact, obstacles, parts }`.

**Sala:** `ROOM = { x0: -9, x1: 9, z0: -6, z1: 7, h: 4,6 }` (metros). El ventanal está en `z0` mirando a −Z (hacia la ciudad); la puerta, en el fondo (`z1`). La mitad delantera queda despejada para moverse entre los objetos de parámetros; el mobiliario va detrás, con un pasillo central.

**Horneado (`bake`)** — técnica clave de rendimiento:
1. Todo lo estático se construye dentro de un grupo `ST` con piezas simples (cajas, cilindros) y **materiales compartidos**: `mat(color, opts)` cachea materiales por clave, así que dos piezas del mismo color usan *el mismo objeto material*.
2. Al final, `bake(ST)` recorre todas las mallas, transforma cada geometría a coordenadas de mundo (`applyMatrix4(matrixWorld)`), las agrupa **por material** y concatena sus arrays de vértices en una sola `BufferGeometry` por material.
3. Resultado: cientos de piezas → unas decenas de draw calls.

Restricciones: no usar escalas negativas (invierten el orden de los vértices y las caras se ven del revés); lo interactivo o animado **no** se hornea (necesita moverse por separado).

**Objetos interactivos** (`register(id, group, anchor, color, ringPos, lightPos, lightK)`): reloj 24 h (`hour`), termómetro (`temp`), acumulador eólico (`iws`), corchera (`board`), holo-árbol (`tree`), periódico en atril (`paper`), botón rojo (`alarm`). Cada uno guarda sus mallas (para el raycast), un punto de anclaje (para la etiqueta flotante), un anillo luminoso en el suelo, una luz de acento opcional y los materiales que brillan. `lightK` atenúa la luz de acento de los objetos que se "quemaban" con el bloom.

**Colisiones:** lista de obstáculos en el plano XZ, círculos `{x, z, r}` y rectángulos `{x0, x1, z0, z1}`. `collide()` de `collision.js` (lo llama `rig.js`) empuja al jugador (círculo de radio 0,35) fuera de ellos, lo que produce un deslizamiento natural a lo largo de las paredes.

**`parts`:** referencias a lo que `app.js` y `crisis.js` animan: aguja del reloj, líquido del termómetro, nivel del depósito, aspas, remolino, texturas vivas (corchera, árbol, LED, manómetro, monitores), luz del ventanal, LED del rack, piezas del botón rojo (tapa, seta, balizas) y luces del techo.

### 8.5 `boards.js` — texturas dibujadas

Cada función `makeX()` crea un canvas, su `CanvasTexture` y (si es dinámica) una función `draw(...)`:

| Textura | Tamaño | Dinámica | Contenido |
|---|---|---|---|
| Corchera | 2048×1280 | sí | 5 tarjetas: media real por hora vs curva del modelo; barras por tramo de Iws vs modelo; temperatura; mapa de calor hora × viento del modelo; post-it con los últimos 40 escenarios |
| Holo-árbol | — | sí | El árbol de decisión dibujado, con el camino actual iluminado y las hojas descubiertas |
| LED | — | sí | Estimación grande; en crisis, cabecera roja "⚠ ALERTA" |
| Manómetro | — | sí | Iws en una esfera |
| Monitores (2) | 512×300 | sí | Consola con parámetros y escala de bandas; curva horaria del modelo |
| Reloj, termómetro | — | no | Esferas y escalas |
| Pizarra blanca | — | no | Resumen del modelo (profundidad, MAE, R², importancias) leído de `DATA` |
| Póster, SALIDA, franjas de peligro, placa del botón | — | no | Decorativas |

El fondo de corcho (26.000 motas) se pre-renderiza una vez en otro canvas y se copia en cada redibujado, para no repetir ese trabajo.

### 8.6 `fx.js` — la silueta

`SilhouettePass` es un pase de posprocesado propio (Three.js tiene `OutlinePass`, pero es más pesado y no se incluyó):
1. Marca los objetos seleccionados con una **capa** (*layer* 7) de Three.js.
2. Renderiza **solo esa capa** en blanco sobre negro en una textura (la "máscara").
3. En un shader a pantalla completa, para cada píxel toma 24 muestras de la máscara (12 direcciones a dos distancias); si alguna es blanca y el píxel no, está en el borde → suma el color del contorno.

Solo trabaja cuando hay algo seleccionado. En calidad media la máscara va a media resolución (4 veces menos píxeles).

### 8.7 `crisis.js` — la simulación del botón rojo

Sección 11.

### 8.8 `quality.js` — calidad adaptable

Sección 12.

### 8.9 `app.js` y sus módulos — el laboratorio

`app.js` solo **compone**: crea cada pieza, les pasa lo que necesitan, gestiona los modos (`enterLab`, `showPaper`, `setMode`), decide qué hace cada objeto al usarlo (`useObject`) y ejecuta el bucle (sección 9). El resto está en módulos con una sola responsabilidad:

| Módulo | Responsabilidad | Interfaz principal |
|---|---|---|
| `store.js` | Estado único `S` y `setParams(p, source)`: limita, estima con el árbol, registra hojas y avisa a los suscriptores **en orden** | `createStore(initial)` → `{ S, discovered, setParams, subscribe }` |
| `view.js` | Renderer, escena, cámara, composer, `resize`, calidad aplicada, pérdida del contexto, `warmUp` | `createView(canvas)` → `{ scene, camera, render(), resize(), applyQuality(), lost }` |
| `rig.js` + `collision.js` | Cámara en primera persona: mirada suavizada, viajes (*tweens*), caminar con inercia, balanceo, FOV al correr; colisiones (función pura) | `createRig(camera, …)` → `{ look, startTween, viewAt, update(dt, free, ejes), applyRotation }` |
| `input.js` | Teclado, ratón con y sin *pointer lock*, táctil (arrastre y joystick), rueda. Traduce eventos en intenciones | `createInput({ canvas, rig, state, on })` → `{ axes(), requestLock, suspendLock/resumeLock, mouse, locked }` |
| `hud.js` | Lectura, banda, medidor, parámetros, avisos de extrapolación, delta, microclimas; menú de calidad | `createHud({ store })` → `{ frame(pm) }` · `createQualityMenu` |
| `panel.js` | Tarjeta de ajuste (modal en inmersivo, fija en guiado) y zoom. `PANELS` sale del registro de variables | `createPanel({...})` → `{ show, openParam, close, openZoom, param, open }` |
| `guide.js` | `STOPS` (8 paradas), flechas, puntos, encuadre sobre la tarjeta (`frame`), parada más cercana | `createGuide({...})` → `{ go, goId, step, frame, nearest, current }` |
| `missions.js` + `toast.js` | 7 misiones (escuchan el estado), certificado y cola de avisos | `createMissions({ store, onAllDone })` → `{ complete, seen, setCollapsed }` |
| `labels.js` | Etiquetas flotantes (3D → 2D) y su valor actual | `createLabels({...})` → `{ update }` · `labelValue(id, store)` |
| `progress.js` | Progreso guardado solo en el navegador (`localStorage`), validado al leer; sin DOM | `loadProgress`, `saveProgress`, `clearProgress`, `browserStorage` |

`window.__ag` (puerta de depuración, sección 15) también se monta en `app.js`.

---

## 9. El bucle de render, fotograma a fotograma

`loop()` se registra con `requestAnimationFrame` (rAF): el navegador lo llama antes de cada refresco de pantalla (normalmente 60 veces por segundo; 120 o 144 en pantallas rápidas) y lo pausa cuando la pestaña está oculta.

```
loop(now):
  0. requestAnimationFrame(loop)                         → programa el siguiente
  1. Límite de FPS (calidad media/baja): si no ha pasado 1/60 s, salir
  2. Si el periódico tapa la escena → salir sin dibujar (salvo 2 fotogramas de "calentamiento")
  3. dt = tiempo desde el último fotograma (limitado a 0,05 s; nunca negativo)
     sampleFrame(dt real)                                → regulador de calidad
  4. Movimiento: teclado o joystick → velocidad deseada → aceleración suave → colisiones
     Cámara: viaje animado (tween) o suavizado de la mirada; balanceo al andar; FOV al correr
  5. crisis.update(dt)                                   → fases, luces, partículas, sonido, temblor
  6. Atmósfera: vis.smog, vis.hour, vis.wind, vis.pm se acercan a su objetivo
     city.setState(vis) ; city.update(dt)
  7. Luz del ventanal = color del horizonte, intensidad según día y smog
  8. Objetos: aguja del reloj, líquido del termómetro, depósito, aspas, remolino, LED del rack
  9. Raycast → objeto apuntado; silueta; pulso de brillo de los objetos y anillos
 10. Pizarras y monitores: si hay cambios y han pasado ≥ Q.boardsEvery s, redibujar
 11. HUD (solo si el valor ha cambiado), etiquetas flotantes, aviso, cursor
 12. Render: composer.render() o renderer.render() según la calidad
     (el temblor de cámara se suma justo antes y se resta justo después)
```

### 9.1 Suavizado independiente de los FPS

El estado (`S`) cambia de golpe cuando mueves un deslizador, pero lo visual no debe saltar. En cada fotograma:

```
k = 1 − e^(−3·dt)
vis.x += (objetivo − vis.x) · k
```

Es un **filtro exponencial** (un sistema de primer orden). Usar `e^(−λ·dt)` en vez de un factor fijo (p. ej. 0,1) hace que la velocidad de convergencia sea la misma a 30, 60 o 144 FPS: tras 1 segundo siempre se ha recorrido `1 − e^(−3) ≈ 95 %` del camino. El mismo patrón se usa en la mirada (`λ = 30`, casi instantáneo), la aceleración al andar (`λ = 9/11`) y la crisis.

**Bug histórico que conviene conocer:** el reloj usaba la marca de tiempo que pasa rAF. En los primeros fotogramas esa marca podía ser *anterior* al instante en que se creó el reloj, dando un `dt` negativo; con `dt < 0`, `k` se hace negativo y grande, y el valor del HUD llegaba a −3.000. Se corrigió usando `performance.now()` y `max(0, dt)`. Moraleja: **todo cálculo con `dt` debe protegerse de valores negativos o enormes**.

### 9.2 Movimiento en primera persona

- La cámara usa orden de rotación `'YXZ'`: primero gira en horizontal (*yaw*) y luego inclina (*pitch*), como una cabeza. Así el horizonte nunca se tuerce.
- Vector "adelante" en el plano: `(−sin yaw, 0, −cos yaw)`; "derecha": `(cos yaw, 0, −sin yaw)`.
- Velocidad: 3,1 m/s andando, 5,4 corriendo; con el joystick, de 1,2 a 4,6 según la inclinación.
- Colisión: tras mover, `collide()` (`collision.js`, función pura con pruebas) limita la posición a la sala y empuja fuera de cada obstáculo (para un rectángulo, el punto más cercano del rectángulo al jugador; si la distancia es menor que el radio, se recoloca a distancia exacta). Como solo se corrige la componente que penetra, el jugador **resbala** por las paredes.

---

## 10. Flujos completos de principio a fin

### 10.1 Mover el deslizador del viento

```
usuario arrastra #panelSlider (0…1)
  │ evento 'input' (panel.js)
  ▼
PANELS.iws.fromS(s) = iwsFromSlider(s)          escala log → Iws (p. ej. 25,3)
  ▼
store.setParams({ iws: 25,3 }, 'panel')        (store.js)
  ├─ clampFeature: limita valores a rangos válidos (features.js)
  ├─ predictState(S) → { value: 62,4, leaf: 17, path: [0,1,…,17] }
  ├─ S.pm, S.path, S.leaf actualizados; ¿hoja nueva?; referencia de la misión del viento
  └─ avisa a los suscriptores, en el orden en que se suscribieron:
       1. hud.js:      banda, color, medidor, parámetros, aviso p1–p99, delta «▼ −31 µg/m³ más limpio»,
                       contador de microclimas (+ aviso si la hoja es nueva)
       2. missions.js: primer ajuste, barrendero invisible, cielo azul…
       3. panel.js:    valor grande y «Estimación en directo» (si la tarjeta está abierta)
       4. app.js:      boardsDirty = true
  ▼
siguientes fotogramas (loop):
  ├─ vis.smog → smogLevel(62,4), suavizado
  ├─ vis.wind → sliderFromIws(25,3), suavizado
  ├─ city: menos niebla, cielo más azul, menos partículas, deriva más rápida, bruma que se aclara
  ├─ laboratorio: entra más luz por el ventanal; el depósito se llena; las aspas giran más rápido
  ├─ corchera, holo-árbol (nuevo camino iluminado), LED, monitores se redibujan
  └─ el número del HUD "cuenta" hacia 62 (hud.frame)
```

### 10.2 Entrar al laboratorio y cambiar de modo

`enterLab(m)` anima la salida del periódico, muestra el HUD y llama a `setMode(m)`. El modo es una variable más una **clase en `<body>`** (`body.free` / `body.guided`); el CSS muestra u oculta elementos según esa clase. Al pasar de libre a guiado, se elige la parada más cercana a donde estás mirando (`guide.nearest()`: ángulo entre la dirección de la cámara y cada objeto, más una penalización por distancia).

### 10.3 El encuadre del modo guiado

Cada parada tiene `pos` (dónde se coloca la cámara) y `at` (hacia dónde mira). Pero la tarjeta inferior tapa la parte baja de la pantalla, así que mirar "al centro" dejaría el objeto medio tapado. `guide.frame()` (`guide.js`) corrige el ángulo:

```
d  = at − pos
yaw   = atan2(−d.x, −d.z)
pitch = atan2(d.y, |d.xz|)
free  = centro del hueco libre en coordenadas normalizadas (−1…1)
pitch −= atan(free.y · tan(fov/2))                    tarjeta abajo   → el objeto sube
yaw   += atan(free.x · tan(fov/2) · aspect)           hoja lateral    → el objeto se va a la izquierda
```

La idea: en una proyección en perspectiva, un punto que aparece en la coordenada normalizada `y` de la pantalla está a un ángulo `atan(y · tan(fov/2))` del eje de la cámara. Girando la cámara ese ángulo en sentido contrario, el objeto queda centrado en el hueco libre. El hueco se calcula con `getBoundingClientRect()` de la tarjeta, por eso funciona con cualquier tamaño de pantalla (y se recalcula al redimensionar).

Los viajes entre paradas son *tweens*: interpolación de posición y ángulos con una curva *ease-in-out* cúbica, con duración proporcional a la distancia y al giro.

### 10.4 Etiquetas flotantes (3D → 2D)

Cada fotograma, para cada objeto: `anchor.project(camera)` da coordenadas normalizadas (−1…1); se convierten a píxeles y se mueve un `<div>` con `transform: translate(...)` (que el navegador compone en GPU sin recalcular el layout). Se ocultan si quedan detrás de la cámara, fuera de pantalla, a más de 16 m o si son el objeto de la parada guiada actual; su tamaño y opacidad dependen de la distancia. Solo se escribe en el DOM si el valor cambia.

---

## 11. La simulación de crisis por dentro

### 11.1 Integración por inyección de dependencias

`crisis.js` no importa `app.js`. Recibe un objeto `ctx` con todo lo que necesita:

```js
createCrisis({
  scene, S, setParams, labApi, city, panels, colors, reduceMotion,
  getMode, complete, markDirty,
  viewWindow,   // mueve la cámara al ventanal
  onStart,      // app.js suelta el ratón, cierra paneles…
  onEnd,        // app.js cambia de modo al salir
})
// devuelve { start, update, shakeRot, shakePos, active, phase, TARGET }
```

Ventajas: el módulo es testeable por separado y la dirección de la dependencia es clara (main conoce a crisis; crisis no conoce a main).

### 11.2 Máquina de estados

```
          start()
 idle ───────────► press ──(0,55 s)──► intro ──(4,2 s)──► decide ◄──────────┐
  ▲                (tapa se abre,       (cámara al ventanal,      │          │
  │                 seta se hunde)       escenario extremo,       │ aplicar  │ (2 s) si pm > objetivo
  │                                      chispas, klaxon)         ▼          │
  │                                                           feedback ──────┘
  │                                                               │ pm ≤ 55,4
  │                                                               ▼
  │   end('free'|'guided'|prevMode)                              win ──(3,6 s)──► summary
  └───────────────────────────────────────────────────────────────────────────────┘
                                     end('repeat') → start(true) (salta 'press')
```

Las transiciones dependen de `pt` (tiempo en la fase actual, sumado con `dt`), no de `setTimeout`: así todo se pausa con la pestaña y va al ritmo del bucle.

### 11.3 Lógica de juego

- **Escenario extremo** (`extremeScenario()`): busca entre noches de invierno en calma (horas 21–2, −8 a 2 °C, Iws 0,9–2,7) la combinación con mayor estimación → 22 h, −4 °C, Iws 0,9 = 183,88 µg/m³. Se calcula con el árbol, así que si se reentrena el modelo, el escenario se adapta solo.
- **Objetivo**: `TARGET = BANDS[2].max = 55,4` (fin de la banda «Elevado»).
- **Gravedad**: `sev = (pm − 55,4) / (pm_inicial − 55,4)`, de 1 a 0. Controla la intensidad de todo: rojo del cielo, vehículos de emergencia, sirena, temblor, luces de la sala.
- **Personas con síntomas** (**indicador ilustrativo, no epidemiológico**): `max(0, pm − 35,4) · 10` por hora; se acumulan con 1 s real = 1 minuto simulado.
- **Feedback por decisión**: según Δ = pm_después − pm_antes: «¡Gran mejora!» (Δ ≤ −40), «Mejora», «Sin efecto» (|Δ| ≤ 0,5), «Empeora», «¡Empeora mucho!» (Δ ≥ 30). El tamaño del texto escala con |Δ|.
- **Pista**: si dos decisiones seguidas no mejoran, sugiere la variable con mayor importancia en el árbol (de `DATA`).

### 11.4 Efectos (y cómo se mantienen baratos)

- **Sin luces nuevas**: se reutilizan las del techo (rojas y girando con `sin(t)`; en la fiesta, tono HSL que rota). Las balizas son emisivos + conos aditivos con textura de degradado.
- **Partículas** (`Sparks`): búfer fijo de N puntos con mezcla **aditiva**; para "apagar" una partícula se multiplica su color por la vida restante (en aditivo, negro = invisible), así no hace falta un shader propio. Fuegos artificiales con colores > 1 para que el bloom los haga brillar incluso de día.
- **Confeti**: canvas 2D a pantalla completa, solo activo mientras cae.
- **Temblor de cámara**: rotación y desplazamiento pseudoaleatorios. El desplazamiento se suma a la cámara **solo durante el render** y se resta después, para no acumularse en la posición real.
- **Sonido sintetizado** (Web Audio): sirena = dos osciladores (diente de sierra y cuadrada) cuya frecuencia modula un LFO lento; retumbo = ruido blanco con filtro paso bajo a 85 Hz; explosiones = ruido filtrado paso banda con envolvente exponencial; fanfarria = acordes con osciladores triangulares. El `AudioContext` se crea al pulsar el botón (los navegadores exigen un gesto del usuario para reproducir audio).

### 11.5 Informe final

Cinco KPI, tres gráficas SVG generadas a mano (PM2.5 escalonado con el objetivo y marcadores D1, D2…; personas acumuladas frente a "sin actuar"; barras del efecto de cada decisión), con `<title>` como tooltip, una tabla y botones para repetir o volver a cualquier modo. La celebración completa la misión 7 «Gestor de crisis».

---

## 12. Rendimiento y calidad adaptable

### 12.1 El problema

La misma web debe ir fluida en un PC con gráfica dedicada, en un portátil con gráfica integrada y en un móvil de gama baja. Las diferencias de potencia son de 10× a 50×. No basta con un único ajuste: hay que **detectar** y **adaptarse**.

### 12.2 Niveles (`quality.js`, objeto `PRESETS`)

| Ajuste | Alta | Media | Baja |
|---|---|---|---|
| Pixel ratio máximo | 1,75 | 1,25 | 1 |
| Posprocesado (composer) | sí | sí | **no** (render directo) |
| Bloom | sí (resolución completa/2) | sí (×0,6) | no |
| Máscara de silueta | resolución completa | 1/2 | — (sin posprocesado) |
| Luces de acento (6 PointLight) | sí | sí | **no** |
| Materiales | Standard (PBR) | Standard | **Lambert** |
| Partículas de PM2.5 | 100 % | 60 % | 32 % |
| Coches | 100 % | 70 % | 40 % |
| Capas de bruma | 6 | 4 | 3 |
| Fuegos y confeti | 100 % | 70 % | 45 % |
| Redibujado de pizarras | 0,16 s | 0,25 s | 0,4 s |
| `backdrop-filter` (desenfoque CSS) | sí | no | no |
| Límite de FPS | — | 60 | 60 |

Al reducir partículas, se **compensa** su tamaño y opacidad (`× 1/q^0,3`) para que la densidad visual (y por tanto la lectura de la contaminación) no cambie: el requisito de que la ciudad refleje la estimación se mantiene en todos los niveles.

### 12.3 Detección inicial

`detect()` crea un contexto WebGL temporal, lee el nombre de la GPU (`WEBGL_debug_renderer_info`), lo destruye y combina:
- GPU por software (SwiftShader, llvmpipe…), ≤ 2 GB de memoria (`navigator.deviceMemory`) o ≤ 2 núcleos → **baja**.
- Móvil (por *user agent* o iPad con táctil) → **media**, o **baja** si ≤ 4 GB o la GPU es antigua (Mali-4xx/T, Adreno 2xx–5xx, PowerVR…).
- GPU integrada (Intel, Radeon Graphics, Vega…) → **media**.
- Resto → **alta**.

Se hace antes de crear el renderer porque dos decisiones solo se pueden tomar al arrancar: el **antialias** del contexto WebGL (no se puede cambiar después) y el **tipo de material** (cambiarlo exigiría reconstruir la escena).

### 12.4 Regulador en marcha (`sampleFrame`)

Solo en modo «Automática». Mide los FPS reales en ventanas de 1,6 s:
- FPS < ~42 → baja la **escala de resolución** (`Q.scale`, −0,12 o −0,2) hasta un mínimo; si ya está al mínimo, **baja de nivel**.
- FPS ≥ 93 % del objetivo dos ventanas seguidas → sube la escala; si está a 1, nunca ha bajado y va sobrado seis ventanas, sube de nivel.
- Ignora ventanas con fotogramas > 0,25 s (pestaña oculta, compilación de shaders) y deja un margen tras cada cambio.

Bajar la resolución es la palanca más eficaz porque el coste de casi todo (iluminación por píxel, posprocesado, partículas) es proporcional al número de píxeles. Es la misma técnica que usan las consolas (*dynamic resolution scaling*).

Cada cambio emite un evento (`onQualityChange`) que `app.js` aplica en `applyQuality()` (con `view.applyQuality()`): pixel ratio, tamaño del composer, bloom, silueta, clase CSS `lowfx`, visibilidad de las luces de acento y el texto del menú.

### 12.5 Optimizaciones que valen para todos

- **Three.js minificado** con esbuild: 2,1 MB → 725 kB (≈190 kB comprimido con gzip).
- **Fusión de geometrías** (edificios, montañas, calles, mobiliario horneado) e **instanciado** (árboles).
- **No dibujar** mientras el periódico tapa la escena.
- **Precompilar shaders** durante la lectura del periódico.
- **Pizarras solo si se ven.** Cada lienzo vivo (corchera, holo-árbol, LED, manómetro, monitores) tiene su marca de «sucio» y una esfera envolvente (`parts.spots`, calculada en `lab.js` antes del horneado). Al cambiar el estado se marcan todos, pero el bucle solo redibuja los que intersecan el campo de visión de la cámara (`THREE.Frustum`) o están ampliados en el zoom. Mirando por el ventanal, la corchera (2048×1280) no se redibuja; se pone al día al mirarla.
- **Cero escrituras redundantes en el DOM**: el HUD y las etiquetas comparan con el último valor antes de escribir (escribir en el DOM puede forzar recálculos de estilo y layout).
- **Cero reservas de memoria por fotograma** en los bucles calientes (vectores y colores reutilizados), para no provocar pausas del recolector de basura.
- **Límite de 60 FPS** en media/baja: en pantallas de 120–144 Hz se ahorra la mitad de trabajo y batería.
- **Bloom y silueta a resolución reducida** (el desenfoque no necesita detalle).
- **`backdrop-filter` desactivado** en media/baja: un desenfoque CSS sobre un canvas que cambia cada fotograma obliga a recalcularlo cada fotograma, por cada panel de cristal.

---

## 13. Interfaz, CSS y versión móvil

### 13.1 Capas (z-index)

```
60  #loading           indicador de carga
55  #modePick          botones "Experiencia inmersiva / guiada"
50  #paperStage        periódico
40  #zoom, #cert       modales
30  #panel             tarjeta de ajuste (modo inmersivo)
20  #crisis            interfaz de la simulación
12  #panel             (en modo guiado: tarjeta fija abajo)
10  #hud               HUD, menús, flechas, joystick
 5  #labels            etiquetas flotantes
 0  #scene             canvas WebGL
```

`#hud` tiene `pointer-events: none` y sus hijos `auto`: los clics en zonas vacías atraviesan el HUD y llegan al canvas.

### 13.2 El estado se refleja en clases de `<body>`

| Clase | Significado | Efecto CSS |
|---|---|---|
| `free` / `guided` | Modo actual | Muestra flechas y tarjeta guiada, o barra de parámetros, "Ir a", ayuda… |
| `locked` | Ratón capturado | Muestra la mira central |
| `touch` | Último puntero fue táctil | Muestra el joystick, oculta ayudas de teclado |
| `lowfx` | Calidad media/baja | Quita `backdrop-filter`, fondos más opacos |
| `crisis`, `crisis-win` | Simulación activa / celebración | Oculta HUD, etiquetas y tarjeta; viñeta roja o no |

Este patrón (el JS cambia una clase, el CSS decide qué se ve) mantiene la lógica de presentación fuera del JS.

### 13.3 Diseño adaptable (*responsive*)

- **> 980 px**: diseño de escritorio. HUD a la izquierda, misiones a la derecha, "Ir a" en columna abajo a la izquierda, ayuda de teclas.
- **≤ 980 px (tableta)**: misiones (plegadas), ajustes e «Ir a» (plegable) en una columna a la derecha.
- **≤ 720 px (móvil vertical)**: HUD compacto; barra de parámetros abajo; conmutador de modo y botón Ventanal solo con icono; panel del modo inmersivo como **hoja inferior** (*bottom sheet*); banner de crisis en dos filas.
- **Altura ≤ 520 px en horizontal (móvil apaisado)**: la tarjeta del modo guiado pasa a ser una **hoja lateral** y `guide.frame()` encuadra el objeto en el hueco de su izquierda.
- **Áreas seguras**: `viewport-fit=cover` + `env(safe-area-inset-*)` para no quedar bajo el notch o la barra de inicio.
- `100dvh` (altura dinámica del viewport) en lugar de `100vh`, porque en móvil la barra del navegador cambia la altura visible.

### 13.4 Entrada unificada con Pointer Events

Ratón, dedo y lápiz generan los mismos eventos (`pointerdown/move/up`) con un `pointerType`. El proyecto:
- Arrastrar en el canvas = mirar (en táctil "arrastras el mundo": dirección invertida respecto al ratón).
- Cada dedo se identifica por `pointerId`: un dedo en el joystick y otro mirando funcionan a la vez sin interferir.
- Un toque corto (< 12 px de movimiento en táctil, < 6 px con ratón) es un "clic" → raycast → usar objeto.
- El joystick captura su puntero (`setPointerCapture`) para seguir recibiendo eventos aunque el dedo salga del círculo.
- `touch-action: none` en el canvas y el joystick impide que el navegador haga scroll o zoom con esos gestos.

### 13.5 Pointer Lock (modo inmersivo con ratón)

`canvas.requestPointerLock({ unadjustedMovement: true })` oculta el cursor y entrega el movimiento "en bruto" (`movementX/Y`), sin la aceleración del sistema operativo. Algunos navegadores mandan un pico enorme justo al capturar; se descartan los 2 primeros eventos y cualquier salto > 300 px. Al cerrar un panel con su botón (que es un gesto del usuario) se recaptura el ratón automáticamente; con `Esc` no se puede, porque el navegador no lo permite.

### 13.6 Accesibilidad y movimiento reducido

`prefers-reduced-motion` desactiva animaciones de entrada, viajes de cámara animados y reduce el confeti. Los paneles son `role="dialog"`, los botones tienen `aria-label`, el HUD de lectura es `aria-live`. Formatos numéricos en `es-ES` (coma decimal).

### 13.7 Instalable como aplicación

`manifest.webmanifest` (nombre, icono SVG, `display: standalone`, colores) + metas de Apple. Desde Chrome/Edge (escritorio o Android) aparece "Instalar"; en iOS, "Añadir a pantalla de inicio".

**Sin conexión (solo en la versión compilada).** `web/sw.js` es un *service worker*: un script que el navegador ejecuta aparte y que puede responder a las peticiones de la página. `tools/build.py` marca `dist/index.html` con `<meta name="ag-build">` y rellena en `sw.js` la versión y la lista de recursos (página, módulos con huella, estilos, fuentes, datos, iconos). `main.js` solo lo registra si ve esa marca y el contexto es seguro (https o localhost); en desarrollo no, para no servir archivos viejos. Estrategias: recursos con huella → primero la caché (son inmutables); la página → primero la red y, sin conexión, la copia guardada; el resto (`data/model.json`) → red y, si falla, caché. Al activarse una versión nueva borra las cachés anteriores. Ver ADR 0005.

---

## 14. Estado global y convenciones

### 14.1 Los objetos de estado

| Objeto | Dónde | Qué guarda | Quién lo cambia |
|---|---|---|---|
| `S` | store.js | `hour, temp, iws` (entradas), `pm, path, leaf` (salida del modelo) | **Solo `setParams`** |
| `discovered` | store.js | Hojas descubiertas (Set) | `setParams` |
| `vis` | app.js | Versión suavizada para lo visual: `smog, hour, wind, liquid, pm` | El bucle |
| `Q` | quality.js | Ajustes de calidad vigentes | `setTier`, regulador, menú |
| `mode`, `inLab`, `hovered` | app.js | Modo, si estás en el laboratorio, objeto apuntado | Funciones de modo y raycast |
| `param`, `info` | panel.js | Qué muestra la tarjeta | `show`, `openParam`, `close`, `hide` |
| `gi` | guide.js | Parada guiada actual | `go`, `step` |
| `yaw`, `pitch`, `tween`, velocidad | rig.js | Orientación, viaje en curso, inercia | `look`, `startTween`, `update` |
| teclas, `locked`, joystick | input.js | Entrada en curso | Eventos del navegador |
| `done`, `seen` | missions.js | Misiones cumplidas, zooms vistos | `complete`, `seen` |
| `ag-progress` (localStorage) | progress.js | Misiones, zooms y hojas (`{ v: 1, done, seen, leaves }`), validado al leer | `saveNow` en app.js (misión, zoom u hoja nueva); «Borrar progreso» |
| `dirty`, `boardDraws` | app.js | Lienzos pendientes de redibujar y contador de dibujos | Suscripción al estado y bucle |
| estado interno de crisis | crisis.js | `phase, pt, rec (decisiones, muestras, casos), vis (alert, party, shake)` | La propia crisis |

**Patrón clave: una sola puerta de entrada.** Cualquier cambio de parámetros (deslizador, rueda, escenario rápido, crisis) pasa por `store.setParams(p, source)`, y quien necesita reaccionar se suscribe con `store.subscribe(fn)` en lugar de que `setParams` llame a cada módulo. El argumento `source` (`'init' | 'panel' | 'preset' | 'wheel' | 'crisis'`) permite reaccionar distinto: por ejemplo, los cambios de la crisis no cuentan para las demás misiones ni muestran el aviso de microclima nuevo.

### 14.2 Convenciones del proyecto

- **Todo número visible sale de `DATA`.** Si el modelo cambia, la web se actualiza sola (también el antetítulo del periódico y la primera pregunta del árbol en la pizarra).
- **Textos en `i18n/es.js`, constantes en `config.js`, variables en `features.js`.** Nada de frases ni umbrales sueltos en los módulos de interfaz.
- **La visualización siempre depende de la estimación**, nunca es decorativa (requisito del reto).
- Archivos de `web/data/` = generados; no se editan.
- Sin bundler ni npm en la web.
- Español en interfaz, comentarios y documentación.
- Rendimiento: materiales iluminados con `lit()`; cantidades de efectos escaladas por `Q`; no añadir `PointLight` sin necesidad; no escribir en el DOM si el valor no cambia; no reservar objetos dentro de `update`.
- Muebles nuevos: fuera de la zona delantera y del pasillo central, con sombra de contacto y obstáculo.
- Toda interfaz nueva debe funcionar con ratón, teclado y táctil, y revisarse en móvil vertical, horizontal y tableta.
- Tras cada cambio, actualizar `CLAUDE.md` (secciones y registro de cambios) y `README.md`.

---

## 15. Ejecutar, depurar y probar

### 15.1 Ejecutar

```bash
uv sync                      # instala Python 3.12 y las dependencias exactas
uv run analysis/analyze.py   # (opcional) regenera web/data/model.json y model.js
uv run serve.py              # http://localhost:8000 y abre el navegador
uv run serve.py --lan        # además, accesible desde el móvil en la misma wifi
uv run serve.py --port 9000 --no-browser
```

Hace falta servidor HTTP porque los módulos ES no se cargan desde `file://`. Cualquier servidor estático vale (`python -m http.server -d web 8000`).

### 15.2 Puerta de depuración `window.__ag`

Solo existe si la web se abre con **`?debug`** en la URL (o con `localStorage['ag-debug'] = '1'`): en producción no se exponen las piezas internas. Desde la consola del navegador (F12):

```js
__ag.setParams({ hour: 3, temp: -5, iws: 1 })   // cambia el escenario
__ag.state                                        // S
__ag.vis                                          // valores suavizados
__ag.mode; __ag.setMode('guided'); __ag.enter('free')
__ag.go(3, true)                                  // parada guiada 3, sin animación
__ag.view([0,1.65,0], [0,2,-30])                  // cámara instantánea
__ag.crisis().start(); __ag.crisis().phase
__ag.quality.Q; __ag.quality.setChoice('low')
__ag.fx.renderer.info.render.calls                // llamadas de dibujo del último fotograma
```

### 15.3 Pruebas automáticas

Todo se ejecuta con un solo comando, en el mismo orden que la CI:

```bash
uv run tools/check.py          # ruff, pytest, CSP, biome, node --test y reproducibilidad de los datos
uv run tools/check.py --e2e    # además, el recorrido completo en Chrome sin interfaz
```

| Capa | Herramienta | Qué comprueba |
|---|---|---|
| Lint Python | **ruff** (lint + formato) | Errores, imports, estilo; `zip(strict=True)` como red de seguridad en los cruces de tramos |
| Análisis | **pytest** `tests/python/test_analysis.py` | Limpieza (41.757 filas), patrones, split 80/20, que el árbol mejora las tres referencias, semilla fija y que **regenerar los datos da los mismos bytes** que los publicados |
| Contrato | `tests/python/test_contract.py` | Estructura de `model.json` (sin ciclos ni nodos huérfanos), `model.js` = envoltorio exacto de `model.json` y **paridad**: el recorrido del JSON y el `web/js/model.js` real (ejecutado con Node) coinciden con `sklearn.predict` en ~62.000 casos |
| Seguridad | `tests/python/test_security.py` | Huellas de three.js, hash de la CSP, CSP restrictiva, ningún recurso de terceros, sin manejadores en línea, y el servidor local (cabeceras, sin listados, sin salir de `web/`) |
| JS unitario | **node --test** `tests/js/` | `model.js` (camino, umbral `<=`, bandas, `smogLevel`, escala log invertible, reglas), `util.js` (`esc`, `fmt`) y `contract.test.mjs` (`validate` acepta los datos publicados y rechaza versiones, variables y nodos incorrectos; `features.js`: orden, límites, rueda y escalas invertibles) |
| Estado, colisiones y datos | `tests/js/store.test.mjs`, `collision.test.mjs`, `data-source.test.mjs` | `setParams` limita, estima, registra hojas y avisa en orden; referencia de la misión del viento; paredes y obstáculos; orientación; fuente de datos (script, JSON y errores de red, HTTP o JSON como errores de datos) |
| Compilación | `tests/python/test_build.py` | `tools/build.py` es determinista, no toca `web/`, la CSP vale, el importmap cubre todos los módulos, cada `?v=` coincide con el contenido del archivo y el service worker queda marcado y rellenado (solo en `dist/`) |
| Progreso | `tests/js/progress.test.mjs` | Guardar y leer, descartar ids desconocidos y formatos de otra versión, tolerar almacenamiento corrupto, lleno o bloqueado |
| Versión del contrato | `tests/python/test_contract.py` | `meta` correcto y **misma `SCHEMA_VERSION` y variables** en `analyze.py` y `contract.js` |
| Lint JS | **Biome** 2.6.10 vía `npx` (sin `package.json`) | Variables sin declarar o sin usar, imports muertos, asignaciones en expresiones… |
| E2E | `tests/e2e/smoke.mjs` | Ver abajo |

**E2E con Chrome sin interfaz.** `tests/e2e/cdp.mjs` es un cliente propio de **CDP** (Chrome DevTools Protocol, un WebSocket con comandos JSON) sin dependencias. `smoke.mjs` arranca `serve.py` en un puerto aleatorio y Chrome *headless*, abre la web con `?debug`, ejecuta código con `Runtime.evaluate` (usando `__ag` y clics por DOM) y recoge excepciones, errores de consola, violaciones de CSP y todas las peticiones de red. Escenarios: recorrido completo (periódico → 8 paradas guiadas → HUD → inmersivo → crisis hasta el informe), modo inmersivo con eventos reales (W para caminar, rueda sobre el reloj, barra de parámetros, Esc, viaje «Ir a» y que la corchera no se redibuje si no se ve), progreso que sobrevive a recargar y se borra en dos pasos, `model.js` que no carga (la web arranca con `model.json`), pérdida y recuperación del contexto WebGL, `__ag` ausente sin `?debug`, datos que no cargan (interceptados con `Fetch.failRequest`), datos de otra versión del esquema (servidos con `Fetch.fulfillRequest`), móvil vertical emulado y equipo sin WebGL (`--disable-3d-apis`). Falla si hay cualquier error o una sola petición a otro dominio. Con `--dir dist` (o `AG_DIR=dist`) prueba la versión compilada, exige que todo recurso propio se pida con su huella y añade un escenario **sin conexión**: carga con un servidor propio, espera al service worker, apaga el servidor y recarga. Las pestañas de prueba se saltan el service worker (`Network.setBypassServiceWorker`) salvo en ese escenario, para que la intercepción de red funcione. `AG_SHOTS=1` guarda capturas en `tests/e2e/out/`.

**Integración continua** (`.github/workflows/ci.yml`): en cada push y pull request, tres trabajos (Python, JS y E2E, este con las capturas como artefacto). En `main`, si todo pasa y la variable `PAGES_FROM_ACTIONS` vale `true`, publica `web/` en GitHub Pages con `actions/deploy-pages`.

Limitación: sin GPU, Chrome usa **SwiftShader** (WebGL por software): la detección siempre da "baja" y los FPS no son representativos. Sirve para comprobar que todo funciona y se ve bien, **no para medir rendimiento real**.

---

## 16. Control de versiones y despliegue

- Repositorio: https://github.com/spokkirdev/Sumendia_AirGuardian (rama `main`).
- `.gitignore`: `.venv/`, `__pycache__/`, `*.pyc`, `.DS_Store`. El CSV (~2 MB) **sí** se versiona, igual que los archivos generados de `web/data/`.
- **GitHub Pages** sirve la rama **`gh-pages`**, que contiene **solo** el contenido de `web/`. Se genera con:

```bash
git subtree push --prefix web origin gh-pages
```

`git subtree` extrae la historia de un subdirectorio como si fuera un repositorio propio. Así la web publicada no incluye Python ni datos crudos, y `index.html` queda en la raíz del sitio.

- `web/.nojekyll`: GitHub Pages procesa por defecto los sitios con Jekyll (un generador de sitios estáticos), que ignora archivos y carpetas que empiezan por `_`. Este archivo vacío lo desactiva.
- Todas las rutas de la web son **relativas** (`./vendor/...`, `css/style.css`), por eso funciona tanto en `localhost:8000/` como en `spokkirdev.github.io/Sumendia_AirGuardian/`.
- Flujo actual: cambio → commit en `main` → `git push` → `git subtree push --prefix web origin gh-pages` → GitHub publica en 1–2 minutos.
- **Flujo recomendado (CI):** en Settings → Pages elegir «GitHub Actions» como fuente y crear la variable `PAGES_FROM_ACTIONS = true`. A partir de ahí, cada push a `main` que pase todas las pruebas se publica solo y la rama `gh-pages` deja de hacer falta.
- **Versión compilada (`tools/build.py`).** En desarrollo, `serve.py` manda `no-store` y siempre se ve lo último. En un hosting real, el navegador guarda en caché los archivos y, tras publicar, un visitante podría mezclar módulos viejos y nuevos. `uv run tools/build.py` copia `web/` en `dist/` y añade a cada URL una huella del contenido (`?v=<10 hex del SHA-256>`): si un archivo cambia, cambia su URL; si no, la caché sigue valiendo. Los módulos se importan con rutas relativas, así que no se toca el código: el importmap de `dist/index.html` remapea cada URL de módulo (también los complementos de three.js) a su versión con huella. Se reescriben las referencias de `index.html` y de `fonts.css`, se recalcula el hash de la CSP y se escribe `build-manifest.json` (archivos y huellas). Es determinista y solo usa la biblioteca estándar. Probar: `uv run serve.py --dir dist`. La CI publica `dist/`; la rama `gh-pages` (con `web/` tal cual) sigue funcionando, solo que sin huellas.
- `.gitattributes` fija el fin de línea LF en todas las plataformas: las huellas SHA-256 y el hash de la CSP dependen de los bytes exactos.

---

## 17. Decisiones de diseño, limitaciones y deuda técnica

### 17.1 Decisiones y alternativas descartadas

Las decisiones de fondo tienen su registro completo (contexto, decisión, alternativas y consecuencias) en [`docs/adr/`](docs/adr/README.md). Resumen:

| Decisión | Alternativa | Por qué |
|---|---|---|
| Inferencia del árbol en JS | API Python (Flask/FastAPI) | Latencia cero, despliegue estático, el modelo es diminuto |
| Árbol de decisión de profundidad 5 | Regresión lineal, random forest, redes | Lo sugiere el enunciado; es interpretable (holo-árbol, reglas legibles) y exportable a JSON en pocas líneas. Las redes están fuera de alcance |
| Split cronológico | Validación cruzada aleatoria | Serie temporal: evitar fuga de información |
| Sin bundler, módulos ES + import map | Vite/Webpack | Menos herramientas, reproducible sin Node; los navegadores modernos lo soportan |
| Three.js | Babylon.js, motor de juego (Unity WebGL) | Ligero, estándar, control fino, sin build |
| Low poly + flat shading | Realismo | Estética clara, barata de dibujar, legible para directivos |
| Emisivos + bloom en vez de luces | Más `PointLight` | Cada luz cuesta en todos los materiales |
| Horneado propio (`bake`) | `BufferGeometryUtils.mergeGeometries` | Evita incluir otro archivo de addons; control sobre atributos |
| Silueta propia | `OutlinePass` de Three.js | Más ligera y solo trabaja cuando hay selección |
| Audio sintetizado | Archivos MP3 | Cero descargas, se adapta en tiempo real a la gravedad |
| Sin service worker | PWA offline | Evitar problemas de caché durante el desarrollo |
| `model.js` (script clásico) además de `model.json` | `fetch('model.json')` | Datos síncronos antes de los módulos, sin código asíncrono de arranque |

### 17.2 Limitaciones del análisis

- R² ≈ 0,15: el modelo capta tendencias, no episodios; error enorme por encima de 150 (MAE 131).
- El error depende del microclima: ±9,6 µg/m³ en la hoja más limpia frente a ±117,5 en la más turbia (la del escenario de crisis). La web muestra el de la hoja actual.
- Predicción escalonada (32 valores posibles).
- Iws es acumulado; algunas combinaciones de la interfaz no son físicas o apenas tienen datos.
- Una sola estación (Embajada de EE. UU.), 2010–2014. Simulación, no pronóstico ni alerta sanitaria.
- El indicador de "personas con síntomas" de la crisis es narrativo.

### 17.3 Deuda técnica y pendientes

- Probar en dispositivos reales (iPhone/Safari, Android modesto, portátil con gráfica integrada) y ajustar los umbrales de detección y del regulador.
- Cambiar a mano a/desde calidad «Baja» no cambia los materiales hasta recargar.
- Iconos PNG del manifiesto por si algún navegador no acepta SVG.
- `IWS_MAX = 400` recorta el máximo real (565).
- Los textos estáticos de `index.html` (HUD, menús, ayudas) aún no están en `i18n`.
- `crisis.js` (~760 líneas) junta estado, audio, partículas e informe; candidato a dividir como se hizo con `app.js`.
- README: completar "Reparto del trabajo" y "otras herramientas de IA".
- **Licencia del código: pendiente de decidir por el equipo** (sin `LICENSE`, el código no es de uso libre por defecto).
- Probar el service worker en Safari/iOS (y el comportamiento de la caché al publicar una versión nueva con una pestaña abierta).

---

## 18. Preguntas para profundizar con Claude

Copia y pega cualquiera de estas en una conversación junto con este documento (y, si quieres más precisión, el archivo de código mencionado):

**Datos y modelo**
1. Explícame con un ejemplo numérico cómo `DecisionTreeRegressor` elige la primera división del árbol (reducción de varianza).
2. ¿Por qué un split aleatorio daría un MAE engañosamente bajo en esta serie temporal? Dame un ejemplo concreto.
3. ¿Qué significa exactamente "importancia de una variable" en un árbol y qué problemas tiene esa medida?
4. Si quisiera mejorar el R², ¿qué variables del dataset añadirías y cómo afectaría a la interfaz?
5. Explícame cómo funciona la prueba de paridad de `tests/python/test_contract.py` (ejecuta `model.js` con Node) y cómo la ampliarías.

**3D y render**
6. Explícame el pipeline de WebGL desde `renderer.render()` hasta el píxel en pantalla: vertex shader, rasterizado, fragment shader.
7. ¿Por qué cada `PointLight` encarece todos los materiales y por qué cambiar el número de luces recompila los shaders?
8. Explícame cómo funciona `UnrealBloomPass` (umbral, mips, desenfoque gaussiano, composición).
9. Recorre el shader del cielo de `city.js` línea a línea.
10. ¿Qué es el tone mapping ACES y por qué hace falta trabajar en espacio de color lineal?
11. Explica cómo funciona la función `bake()` de `lab.js` y qué limitaciones tiene.

**Arquitectura y JavaScript**
12. ¿Cómo funcionan los import maps y los módulos ES sin bundler? ¿Qué pierdo y qué gano frente a Vite?
13. Explícame el patrón de inyección de dependencias de `createCrisis(ctx)` y cómo lo testearía.
14. ¿Por qué el suavizado `1 − e^(−λ·dt)` es independiente de los FPS? Demuéstralo.
15. Propón cómo dividir `crisis.js` en módulos más pequeños sin romper nada, como se hizo con `app.js` (sección 8.9).

**Rendimiento y móvil**
16. ¿Qué es una draw call y cómo medirlas en este proyecto?
17. Explícame el regulador de resolución dinámica de `quality.js` y cómo evitar que oscile.
18. ¿Por qué `backdrop-filter` es caro encima de un canvas WebGL?
19. ¿Cómo depuraría el rendimiento en un móvil real (Chrome remote debugging, Safari Web Inspector)?

**Despliegue**
20. Explícame `git subtree` y la alternativa con GitHub Actions para publicar `web/` en Pages.

---

## 19. Glosario

| Término | Definición |
|---|---|
| **PM2.5** | Partículas en suspensión de diámetro < 2,5 µm; se miden en µg/m³ |
| **Iws** | Velocidad del viento acumulada mientras sopla en la misma dirección (m/s acumulados) |
| **MAE** | *Mean Absolute Error*: media de \|real − predicho\| |
| **R²** | Proporción de la varianza explicada por el modelo (1 = perfecto, 0 = igual que predecir la media) |
| **Baseline** | Modelo trivial de referencia para dar contexto a una métrica |
| **Hoja / microclima** | Nodo final del árbol; su valor es la predicción |
| **Split cronológico** | Separar train/test por fecha, no al azar |
| **WebGL** | API del navegador para dibujar con la GPU |
| **Huella de contenido** | Resumen (SHA-256) de un archivo añadido a su URL (`?v=…`): si el archivo cambia, cambia la URL y la caché no sirve la versión vieja |
| **Service worker** | Script que el navegador ejecuta aparte de la página y que puede responder a sus peticiones (aquí, desde una caché para funcionar sin conexión) |
| **Frustum** | Pirámide truncada que ve la cámara; lo que queda fuera no aparece en pantalla |
| **ADR** | *Architecture Decision Record*: documento breve que explica una decisión de arquitectura y por qué se tomó |
| **Shader** | Programa que corre en la GPU (vertex: por vértice; fragment: por píxel) |
| **Uniforme** | Variable global de un shader que se fija desde la CPU |
| **Draw call** | Orden de la CPU a la GPU para dibujar una malla |
| **Render target** | Textura en la que se dibuja en lugar de la pantalla |
| **Posprocesado** | Efectos aplicados a la imagen ya renderizada |
| **Bloom** | Halo de luz alrededor de zonas muy brillantes |
| **Tone mapping** | Compresión de valores HDR (> 1) al rango visible |
| **PBR** | *Physically Based Rendering*: iluminación físicamente plausible (rugosidad, metal) |
| **Lambert** | Modelo de iluminación difusa simple y barato |
| **Flat shading** | Una normal por cara: aspecto facetado |
| **Emisivo** | Color que un material emite sin depender de las luces |
| **Low poly** | Estética de pocos polígonos |
| **Hornear (bake)** | Precalcular/fusionar algo estático para ahorrar trabajo en tiempo real |
| **InstancedMesh** | Dibujar muchas copias de una geometría en una llamada |
| **Frustum culling** | Descartar lo que está fuera del campo de visión |
| **Raycasting** | Lanzar un rayo para saber qué objeto hay en un punto de la pantalla |
| **Pixel ratio / DPR** | Píxeles físicos por píxel CSS |
| **rAF** | `requestAnimationFrame`: callback antes de cada refresco de pantalla |
| **dt** | Tiempo transcurrido desde el fotograma anterior |
| **Tween** | Animación interpolada entre dos estados |
| **Yaw / pitch** | Giro horizontal / inclinación vertical de la cámara |
| **FOV** | *Field of view*: ángulo de visión de la cámara |
| **Pointer Lock** | API que captura el ratón y oculta el cursor |
| **Import map** | Tabla que traduce nombres de módulos a URLs en el navegador |
| **CDP** | Chrome DevTools Protocol: control remoto de Chrome |
| **SwiftShader** | Implementación de WebGL por software (sin GPU) |
| **uv** | Gestor de entornos y dependencias de Python |
| **Safe area** | Zona de la pantalla no tapada por el notch o la barra de inicio |
| **Bottom sheet** | Panel que sube desde el borde inferior (patrón móvil) |
