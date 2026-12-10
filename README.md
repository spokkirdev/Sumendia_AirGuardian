# Air Guardian

**Una ciudad interactiva que hace visible la contaminación.**

**Versión en línea:** https://spokkirdev.github.io/Sumendia_AirGuardian/ (GitHub Pages, sin instalar nada).

Air Guardian responde a una pregunta: *¿cómo variaría el nivel estimado de PM2.5 en Pekín al cambiar la hora y las condiciones meteorológicas?*

La experiencia tiene dos partes:

1. **El Observador del Aire.** Una portada de periódico con los patrones encontrados en el análisis de 41.757 horas de datos (2010–2014).
2. **El laboratorio.** Un laboratorio 3D low poly en primera persona con un gran ventanal a Pekín. Tres objetos brillantes controlan el modelo: un **reloj de 24 h** (hora), un **termómetro** (temperatura) y un **acumulador eólico** (viento acumulado, Iws). La bruma, el color del cielo, las partículas en suspensión y la visibilidad de la ciudad y de las montañas dependen de la estimación del modelo. No son un efecto decorativo.

En la sala también hay una **corchera** con gráficas que se redibujan en directo, un **holo-árbol** que muestra el camino que recorre el árbol de decisión, un letrero LED con la estimación, misiones y un contador de "microclimas" (hojas del árbol) descubiertos. El fondo del laboratorio tiene mobiliario low poly (islas de trabajo con microscopios, un puesto de análisis cuyos monitores muestran la estimación en directo, campana extractora, estantería, pizarra con el resumen del modelo, servidores y nevera de muestras). La luz que entra por el ventanal toma el color del cielo, así que el interior también se apaga y se tiñe con la bruma.

Desde el periódico se elige cómo entrar:

- **Experiencia inmersiva:** primera persona libre con teclado y ratón.
- **Experiencia guiada:** sin teclado. Cada objeto aparece centrado y con la silueta resaltada, junto a su tarjeta de ajuste. Dos flechas fijas a los lados llevan al objeto anterior o siguiente, y un botón abajo a la izquierda vuelve en cualquier momento al ventanal para mirar la ciudad.

Un botón abajo a la derecha cambia de un modo a otro en cualquier momento.

### El botón rojo: simulación de crisis

Junto al ventanal, en la pared derecha, hay una consola con un **botón rojo** bajo una tapa de seguridad. Al pulsarlo empieza un episodio de contaminación extrema:

1. **Alarma.** Suenan sirenas (sintetizadas con Web Audio, con botón para silenciarlas), las luces del techo y unas balizas giratorias tiñen la sala de rojo, la cámara tiembla y una bruma se cuela en la sala. Desde cualquier modo, la cámara va sola al ventanal.
2. **La ciudad en alerta.** El modelo recibe la noche de invierno en calma que considera más turbia (22 h, −4 °C, Iws 0,9 → 184 µg/m³, su peor hoja). El cielo se enrojece, las ventanas parpadean en rojo, hay balizas en las azoteas, vehículos de emergencia, reflectores que barren el cielo y un cartel holográfico con la estimación. Un aviso arriba muestra la estimación, el progreso hacia el objetivo y las personas con síntomas.
3. **Decisiones.** El jugador mueve una palanca cada vez (hora, temperatura o viento) y la aplica. El aviso de efecto tiene más o menos énfasis según el cambio: «¡Gran mejora!» en verde, «Empeora» en rojo con temblor, o «Sin efecto» cuando el cambio no cruza ningún umbral del árbol. La ciudad, la sirena y el número de vehículos de emergencia siguen a la nueva estimación. Repite hasta bajar de 55,4 µg/m³ (fin de la banda «Elevado»).
4. **Celebración.** Confeti, fuegos artificiales sobre la ciudad, reflectores y luces de colores en la sala.
5. **Informe.** Duración, decisiones, estimación inicial y final, personas afectadas, casos evitados en 24 h, tres gráficas (PM2.5 durante la crisis, personas afectadas frente a no actuar y efecto de cada decisión) y una tabla. Después se puede repetir la simulación o volver a explorar en modo inmersivo o guiado.

El indicador de personas con síntomas es **ilustrativo**: 10 personas por hora por cada µg/m³ por encima de 35,4. Da escala humana a cada decisión, pero no es un modelo sanitario ni una alerta real. Completar la simulación cumple la misión «Gestor de crisis».

---

## Cómo arrancarlo desde cero

### 1. Requisitos

- [uv](https://docs.astral.sh/uv/) (gestiona Python y las dependencias; no hace falta tener Python instalado).
- Un navegador moderno con WebGL (Chrome, Edge, Firefox o Safari recientes).

Instalar uv si no lo tienes:

```bash
# macOS / Linux
curl -LsSf https://astral.sh/uv/install.sh | sh
# Windows (PowerShell)
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

### 2. Instalar dependencias

Desde la carpeta del proyecto:

```bash
uv sync
```

uv lee `.python-version` (3.12), descarga ese Python si hace falta y crea `.venv` con las versiones exactas de `uv.lock`.

### 3. Ejecutar el análisis y exportar el modelo

```bash
uv run analysis/analyze.py
```

Este paso:

- usa el CSV de `data/PRSA_data_2010.1.1-2014.12.31.csv` (si no existe, lo descarga de UCI o de un espejo);
- elimina las filas con `pm2.5` vacío;
- calcula los patrones;
- entrena el árbol y mide el MAE;
- escribe `web/data/model.json` y `web/data/model.js`, los archivos que lee la web.

El repositorio ya incluye esos archivos generados, así que la web funciona aunque te saltes este paso.

### 4. Abrir la aplicación

```bash
uv run serve.py
```

Se abre `http://localhost:8000` en el navegador. Para usar otro puerto: `uv run serve.py --port 9000`. Para probarla en el móvil o la tableta sin publicar nada: `uv run serve.py --lan` y abrir en el móvil (misma red wifi) la dirección que se muestra en la consola.

> Hace falta un servidor local porque la web usa módulos de JavaScript, que los navegadores no cargan con `file://`. Cualquier servidor estático vale, por ejemplo `uv run python -m http.server -d web 8000`.

La web es estática: la carpeta `web/` se puede publicar tal cual en cualquier hosting estático (GitHub Pages, Netlify, un bucket…). Para publicar es mejor la **versión compilada**: `uv run tools/build.py` genera `dist/`, igual que `web/` pero con una huella de contenido en cada archivo, para que los visitantes nunca mezclen archivos viejos y nuevos de la caché (pruébala con `uv run serve.py --dir dist`). La versión en línea se sirve hoy desde la rama `gh-pages`, que contiene solo `web/`; para actualizarla tras un cambio: `git subtree push --prefix web origin gh-pages` (la CI puede publicar `dist/` en su lugar; ver `.github/workflows/ci.yml`). Three.js (`web/vendor/`) y las fuentes (`web/fonts/`) van incluidos: la web no hace ninguna petición a terceros.

### Rendimiento y móvil

La misma web funciona en un ordenador potente, en un portátil modesto y en el móvil, en vertical y en horizontal:

- **Calidad automática.** Al arrancar se elige un nivel (alta, media o baja) según la GPU, la memoria y si es un móvil. Después, un regulador mide los FPS reales: si no llegan, baja primero la resolución interna y luego el nivel; si sobran, la recupera. El botón de ajustes (⚙, junto a las misiones) permite fijar el nivel a mano; la elección se recuerda.
- **Lo que cambia por nivel.** Alta: resolución completa, brillo (bloom), silueta del objeto destacado, luces de acento y todas las partículas. Media: resolución y brillo reducidos, silueta a media resolución, ~60 % de partículas, sin desenfoques de fondo en la interfaz y como mucho 60 FPS. Baja: sin posprocesado, materiales más simples (Lambert), sin luces de acento, ~30 % de partículas, menos coches y menos capas de bruma. La ciudad sigue reflejando la estimación igual en los tres niveles.
- **Siempre.** Three.js minificado (725 kB en vez de 2,1 MB), montañas y calles fusionadas (≈50 llamadas de dibujo menos), shaders compilados mientras se lee el periódico, sin dibujar la escena mientras el periódico la tapa, y el HUD y las etiquetas solo tocan el DOM cuando cambia un valor.
- **Táctil.** En el modo inmersivo aparece un joystick (abajo a la izquierda) para caminar; al fondo, se corre. Se mira arrastrando y se usa un objeto tocándolo. En pantallas pequeñas, las misiones, los ajustes e «Ir a» se pliegan en una columna a la derecha; en horizontal, la tarjeta del modo guiado pasa a ser una hoja lateral y el objeto se encuadra a su izquierda.
- **Sin conexión.** La versión publicada (`dist/`) guarda lo necesario en la primera visita y después funciona sin red, útil para presentaciones. En desarrollo (`web/`) no se activa, para no servir archivos viejos.
- **Pizarras bajo demanda.** Las pizarras y pantallas solo se redibujan cuando están a la vista (o ampliadas).
- **Como aplicación.** Incluye un manifiesto web: desde el navegador del móvil o del ordenador se puede «Instalar» o «Añadir a pantalla de inicio» (en la versión publicada o en `localhost`).

### Controles

**Experiencia inmersiva**

| Acción | Teclado y ratón | Tableta |
|---|---|---|
| Tomar el control | Clic en la escena (el ratón queda capturado; `Esc` lo suelta) | — |
| Mirar | Mover el ratón (o arrastrar con el ratón suelto) | Arrastrar |
| Moverse | `W` `A` `S` `D` o flechas (`Shift` para correr) | Joystick en pantalla (o "Ir a") |
| Usar un objeto | Apuntar y clic (o `E`) | Tocar el objeto |
| Ajuste rápido | Rueda del ratón mientras apuntas al objeto | — |
| Simulación de crisis | Clic en el botón rojo (o "Ir a → Botón rojo") | Tocar el botón rojo |

Al cerrar un panel con su botón, el ratón vuelve a quedar capturado sin un clic extra. Los tres parámetros también se pueden cambiar desde la barra inferior, y el panel de ajuste incluye escenarios rápidos.

**Experiencia guiada**

| Acción | Ratón o tableta | Teclado |
|---|---|---|
| Objeto anterior / siguiente | Flechas a los lados de la pantalla | `←` `→` |
| Volver al ventanal | Botón "Ventanal" (abajo a la izquierda) | — |
| Ajustar el parámetro | Deslizador y escenarios de la tarjeta inferior | — |
| Mirar alrededor | Arrastrar | — |
| Pasar a modo libre | Botón de abajo a la derecha | — |
| Simulación de crisis | Parada "Botón rojo" → "Iniciar la simulación" | — |

---

## Comprobaciones automáticas

```bash
uv run tools/check.py          # lint (ruff, biome), pruebas (pytest, node --test), CSP, datos reproducibles y compilación
uv run tools/check.py --e2e    # además, el recorrido completo en Chrome sin interfaz (web/ y dist/)
```

Las pruebas verifican, entre otras cosas, que la estimación de la web coincide con la de scikit-learn en más de 60.000 casos, que regenerar los datos da exactamente los mismos archivos y que la web no hace ninguna petición a terceros. La CI de GitHub (`.github/workflows/ci.yml`) ejecuta lo mismo en cada cambio. Hace falta Node ≥ 22 para las pruebas de JavaScript (sin instalar paquetes) y Chrome para las E2E.

## Estructura

```
air-guardian/
├── CHANGELOG.md             # cambios visibles por entrega
├── docs/adr/                # decisiones de arquitectura (por qué el proyecto es como es)
├── pyproject.toml · uv.lock · .python-version
├── analysis/analyze.py      # limpieza, patrones, modelo, MAE y exportación
├── serve.py                 # servidor local (--port, --no-browser, --lan, --dir)
├── tools/csp.py             # mantiene el hash del importmap en la CSP de index.html
├── tools/check.py           # todas las comprobaciones en un comando (como la CI)
├── tools/build.py           # versión para publicar: web/ → dist/ con huellas de contenido
├── tests/                   # python/ (pytest), js/ (node --test), e2e/ (Chrome sin interfaz)
├── .github/workflows/ci.yml # integración continua y publicación en GitHub Pages
├── biome.json               # linter de JavaScript
├── data/PRSA_data_2010.1.1-2014.12.31.csv
└── web/
    ├── index.html · css/style.css · css/fonts.css · manifest.webmanifest · icon.svg
    ├── fonts/               # fuentes woff2 alojadas en el sitio (licencia OFL)
    ├── data/model.json      # árbol + agregados (generado)
    ├── data/model.js        # lo mismo, cargable sin fetch (generado)
    ├── js/model.js          # recorre el árbol igual que scikit-learn
    ├── js/newspaper.js      # portada con gráficos SVG
    ├── js/city.js           # Pekín low poly y atmósfera
    ├── js/lab.js            # laboratorio, mobiliario, luces y objetos interactivos
    ├── js/boards.js         # corchera, holo-árbol, LED, esferas, monitores, pizarra
    ├── js/fx.js             # silueta luminosa del objeto destacado
    ├── js/gfx.js            # utilidades de three.js compartidas (fusión de geometrías, texturas de degradado)
    ├── js/crisis.js         # simulación de crisis del botón rojo (alarma, decisiones, fiesta, informe)
    ├── js/quality.js        # calidad gráfica adaptable (detección del equipo y regulador de FPS)
    ├── js/boot.js           # arranque defensivo: errores, equipos sin WebGL, archivos que no cargan
    ├── js/main.js           # punto de entrada: periódico y carga diferida del laboratorio
    ├── js/app.js            # laboratorio: compone los módulos, modos inmersivo y guiado, bucle
    ├── js/store.js          # estado único y estimación (los demás módulos se suscriben)
    ├── js/view.js · rig.js · collision.js · input.js   # render, cámara, colisiones, teclado/ratón/táctil
    ├── js/hud.js · panel.js · guide.js · missions.js · labels.js · toast.js   # interfaz del laboratorio
    ├── js/data-source.js    # de dónde salen los datos (model.js o, si falta, model.json)
    ├── js/progress.js       # progreso guardado solo en el navegador
    ├── sw.js                # service worker (sin conexión; solo en la versión compilada)
    ├── js/util.js · touch.js # utilidades compartidas y detección táctil
    ├── js/contract.js       # versión del esquema de datos y validación al arrancar
    ├── js/features.js       # registro de variables (rango, escala, marcas, icono)
    ├── js/config.js         # constantes de producto (umbrales, escenarios, crisis)
    ├── js/i18n/             # textos de la interfaz (es.js); base para traducir
    └── vendor/three/        # three.js r186 (MIT); la web carga build/three.min.js
```

---

## Hallazgo principal: el viento barre Pekín

Con el viento acumulado en calma (**Iws < 5**), el PM2.5 medio es **120,9 µg/m³**. Con **Iws ≥ 50** baja a **41,1 µg/m³**, unas **2,9 veces menos**. La caída es escalonada y constante: 129 → 107 → 103 → 89 → 77 → 64 → 35 → 23 µg/m³ al pasar de Iws 0–2 a Iws > 160. Iws es la variable que más pesa en el modelo (72 % de la importancia).

Otros patrones que recoge la portada:

- **Hora:** el pico medio está a la **1 h (113,7)** y el valle a las **15 h (85,5)**. La noche es más turbia que la tarde en las cuatro estaciones.
- **Mes:** febrero (125,7) y octubre (120,4) son los meses peores; agosto (80,0), el mejor.
- **Dirección del viento:** con viento en calma o variable (`cv`) la media es 126,2, frente a 70,1 con viento del noroeste.
- **Temperatura:** sola, apenas correlaciona (Spearman ρ = 0,01). El máximo está entre −5 y 0 °C (119,5) y el aire mejora por encima de 30 °C. En el árbol aporta un 20 % de la importancia, combinada con el viento.
- **Récord:** 994 µg/m³ el 23 de enero de 2012 a la 1 h. El 21,5 % de las horas supera 150 µg/m³.

## Técnica y error

- **Modelo:** `DecisionTreeRegressor(max_depth=5, random_state=42)` de scikit-learn con `hour`, `TEMP` e `Iws`. Tiene 32 hojas ("microclimas").
- **Validación:** orden cronológico. Entrena con el 80 % más antiguo (33.405 h, 2 ene 2010 a 14 ene 2014) y evalúa con el 20 % final (8.352 h, 14 ene a 31 dic 2014).
- **Error en la prueba:**

| Estimador | MAE (µg/m³) |
|---|---|
| **Árbol de decisión (depth 5)** | **64,2** |
| Predecir siempre la media | 69,5 |
| Media por hora del día | 69,4 |
| Predecir siempre la mediana | 65,7 |

R² = 0,15. El árbol mejora un 7,6 % a la media, pero el error sigue siendo alto: capta tendencias, no episodios. Por tramos de valor real, el MAE es 26 µg/m³ entre 75 y 150, y 131 µg/m³ por encima de 150.

- **Error por microclima:** el error no es igual en todas las hojas. En el periodo de prueba va de **±9,6 µg/m³** (mañana tras un frente del noroeste, estimación 18) a **±117,5** (noche de invierno en calma, estimación 184, la más alta); la mediana de las 27 hojas con al menos 30 horas de prueba es ±52,5. El modelo es fiable cuando el aire está limpio y muy poco fiable en los episodios graves.
- **En la web:** el árbol se exporta como lista de nodos (variable, umbral, hijos y valor) y se recorre en JavaScript con la misma regla que scikit-learn (`x <= umbral` → izquierda). La estimación de la web coincide exactamente con la de Python. El HUD muestra el **error típico del microclima actual** («± 57 aquí»; al pasar el ratón se explica) y, si esa hoja tiene menos de 30 horas de prueba, el MAE global.
- **Entradas plausibles:** la interfaz señala el rango habitual (percentiles 5–95) de cada variable. Hora: 0–23. Temperatura: −7 a 30 °C (registrado: −19 a 42). Iws: 0,9 a 114 (registrado: 0,45 a 565), en escala logarítmica. Si se sale del 1–99 %, avisa de que el modelo extrapola.

### Cómo se traduce la estimación en la ciudad

Un único valor `smog = ((PM2.5 − 15) / 170)^0,9`, entre 0 y 1, controla:

- la densidad de la niebla exponencial, que es la visibilidad: con aire limpio se ven las montañas del fondo y con valores altos desaparecen;
- el color del cielo y del horizonte, de azul a ocre y marrón;
- la intensidad y el tono del sol;
- la cantidad, el tamaño y la opacidad de las partículas en suspensión;
- las capas de bruma sobre la ciudad;
- el letrero LED, los monitores del laboratorio y el color de banda del HUD;
- la luz que entra por el ventanal al laboratorio (toma el color del horizonte y se atenúa con la bruma y con la noche);
- durante la simulación de crisis, además: la gravedad de la alerta (rojo del cielo, ventanas y luces de la sala), el volumen y el ritmo de la sirena, el número de vehículos de emergencia, la bruma dentro de la sala, el cartel de la ciudad y las personas con síntomas.

La hora mueve el sol, la noche y las luces de la ciudad. El viento mueve la deriva de las partículas, la turbina y el depósito del acumulador. Las bandas de color usan los cortes de la EPA para PM2.5 solo como escala de referencia, no como alerta sanitaria.

## Limitaciones

- **Poder predictivo bajo.** Con tres variables, el árbol explica el 15 % de la varianza. Faltan factores clave como el punto de rocío, la presión, la dirección del viento, la lluvia, la estación o la persistencia de la contaminación de la hora anterior.
- **Más error justo donde importa.** En el microclima más turbio (noches de invierno en calma) el árbol se equivoca de media ±117,5 µg/m³, casi el doble que el error global. La web lo muestra en el HUD en lugar de ocultarlo tras una media.
- **Árbol escalonado.** Con 32 hojas, la estimación salta por escalones. Algunos cambios de un parámetro no mueven nada y otros mueven mucho. La corchera lo enseña a propósito.
- **Iws es acumulado.** Mide cuánto tiempo y con qué fuerza ha soplado el viento en la misma dirección, no la velocidad instantánea. Se reinicia al cambiar la dirección. Las combinaciones que propone la interfaz no son necesariamente físicas.
- **Combinaciones poco observadas.** Algunas combinaciones, como 38 °C a las 3 h con Iws 300, apenas existen en los datos. La estimación sigue siendo la de la hoja del árbol, sin más información.
- **Datos de una sola estación** (Embajada de EE. UU. en Pekín) entre 2010 y 2014. No es representativo de toda la ciudad ni de hoy.
- **Simulación, no pronóstico.** No es una predicción ambiental ni una alerta sanitaria. La ciudad es esquemática, no un mapa real.
- **Indicador de personas afectadas (simulación de crisis):** es un recurso narrativo lineal sobre la estimación, no una relación epidemiológica.
- **Rendimiento:** la escena 3D necesita WebGL. La calidad se adapta sola, pero en equipos muy antiguos el nivel bajo puede seguir sin llegar a 60 FPS. En el nivel bajo los materiales simplificados se eligen al cargar: si se cambia de nivel a mano, ese detalle se aplica al recargar.

## Seguridad, privacidad y robustez

- **Sin datos personales.** La web no tiene formularios, cuentas ni analítica, y no envía nada a ningún servidor. Solo guarda en el propio navegador (`localStorage`) la calidad gráfica elegida y el progreso del juego (misiones y microclimas descubiertos), que se puede borrar desde el panel de misiones.
- **Sin terceros.** Three.js y las fuentes se sirven desde el propio sitio (antes, Google Fonts recibía la IP de cada visitante). Una política de seguridad de contenidos (CSP) solo permite recursos propios.
- **Integridad.** El CSV descargado se comprueba con su huella SHA-256 y three.js con `web/vendor/three/SHA256SUMS` (coincide con el paquete oficial de npm).
- **Fallos controlados.** Sin WebGL, el periódico sigue funcionando y el laboratorio explica por qué no se puede abrir. Si falta un archivo o hay un error al arrancar, aparece un aviso con la opción de recargar. Si el navegador reinicia la tarjeta gráfica, la escena se pausa y se recupera.
- **Contrato de datos versionado.** `model.json` declara la versión de su esquema y la huella del CSV de origen. La web lo valida al arrancar y, si no es compatible, lo dice claramente en lugar de mostrar una escena rota.
- **Depuración bajo demanda.** Las herramientas de prueba (`window.__ag`) solo existen al abrir la web con `?debug`.

## Herramientas de IA usadas

- **Claude (Anthropic) en Claude Code**, modelo Claude Opus 5.5: generación del script de análisis, del modelo exportado, del frontend en Three.js (laboratorio, ciudad, corchera, periódico), de los estilos y de este README, a partir de nuestras especificaciones de experiencia (periódico inicial, laboratorio en primera persona, objetos que simulan parámetros, corchera en vivo, gamificación).
- La IA también hizo capturas automáticas en un navegador sin interfaz para revisar la composición, la iluminación y la legibilidad, e iterar sobre ellas.
- *[Completad aquí cualquier otra herramienta que hayáis usado y cómo revisasteis lo generado.]*

## Reparto del trabajo

| Persona | Responsabilidades |
|---|---|
| *Asier* | *[completar]* |
| *Alicia* | *[completar]* |

## Créditos y licencias

- Datos: Song Chen, *Beijing PM2.5 Data*, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). DOI 10.24432/C5JS49.
- [three.js](https://threejs.org) r186, licencia MIT (`web/vendor/three/LICENSE`).
- Fuentes (Libre Franklin, Playfair Display, Source Serif 4, UnifrakturMaguntia, Caveat), de Google Fonts, incluidas en `web/fonts/` con licencia SIL OFL 1.1 (`web/fonts/OFL.txt`).
- **Licencia del código de Air Guardian: pendiente de decidir por el equipo** (no hay archivo `LICENSE`, así que por defecto el código no es de uso libre). Antes de compartirlo fuera, elegir una (por ejemplo, MIT si se quiere abierto, o una licencia propietaria si es de la empresa) y añadir `LICENSE`.
