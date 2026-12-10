# 0007 · El laboratorio se divide en módulos con estado único y dependencias por parámetro

**Estado:** aceptada (fase 4, 2026-12-10).

## Contexto
`app.js` había crecido a unas 900 líneas: render, cámara, entrada, HUD, tarjeta, modo guiado, misiones, etiquetas y bucle en un solo archivo, con estado compartido en variables sueltas. Cada cambio obligaba a entenderlo todo.

## Decisión
- **Estado único** en `store.js` (`S`, `setParams`, `subscribe`), sin DOM ni three.js. Quien necesita reaccionar a un cambio se suscribe; `setParams` no conoce a nadie.
- **Un módulo por responsabilidad** (`view`, `rig`, `collision`, `input`, `hud`, `panel`, `guide`, `missions`, `labels`), cada uno con una fábrica `createX(deps)` que recibe por parámetro lo que necesita.
- `app.js` solo compone, gestiona los modos y ejecuta el bucle. **Ningún módulo importa `app.js`.**

## Alternativas descartadas
- **Un framework (React, Vue…):** contradice [0001](0001-web-estatica-sin-bundler.md) y no aporta en una escena 3D con un HUD pequeño.
- **Un objeto de contexto global compartido:** más rápido de hacer, pero esconde las dependencias.

## Consecuencias
- La lógica sin DOM (`store`, `collision`, `progress`, `data-source`) tiene pruebas unitarias con Node.
- Añadir una función nueva = un módulo nuevo o una suscripción, sin tocar el bucle salvo para lo que se dibuja cada fotograma.
- `crisis.js` (~760 líneas) sigue siendo grande; es el siguiente candidato a dividir con el mismo patrón.
