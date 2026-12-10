# 0004 · Calidad gráfica adaptable en lugar de un único nivel

**Estado:** aceptada (2026-12-09).

## Contexto
El laboratorio usa posprocesado (bloom, silueta), miles de partículas y luces. En un portátil con gráfica integrada o en un móvil modesto iba a tirones; rebajarlo para todos empobrecía la experiencia en equipos buenos.

## Decisión
`quality.js` define tres niveles (alta, media, baja), elige uno al arrancar según la GPU, la memoria, los núcleos y si es móvil, y un **regulador** lo ajusta en marcha (primero la resolución, después el nivel) mirando los FPS. El usuario puede fijarlo en el menú ⚙. Los materiales se crean con `lit()` (Standard o Lambert) y las cantidades de efectos se escalan por `Q`.

## Alternativas descartadas
- **Un nivel fijo medio:** peor en los equipos buenos y, aun así, lento en los malos.
- **Solo un menú manual:** los directivos no deberían tener que tocar ajustes gráficos.

## Consecuencias
- Toda funcionalidad visual nueva debe respetar `Q` (partículas, coches, luces, posprocesado).
- Cambiar a/desde «Baja» no cambia los materiales hasta recargar (se decide al construir la escena).
- En pruebas automáticas (SwiftShader, GPU por software) siempre se detecta «baja»: los FPS de la E2E no son representativos.
