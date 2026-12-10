# 0001 · Web estática con módulos ES nativos, sin bundler ni npm

**Estado:** aceptada (2026-12-08; revisada en la fase 4 con [0005](0005-compilacion-con-huellas-y-sin-conexion.md)).

## Contexto
El reto pide un prototipo ejecutable en local y fácil de reproducir. El equipo trabaja sobre todo en Python (análisis con uv). La web solo necesita three.js y unos pocos módulos propios.

## Decisión
La web es una carpeta estática (`web/`) con **módulos ES nativos** y un **importmap**. three.js va incluido en `web/vendor/`. No hay `package.json`, ni bundler, ni paso de compilación obligatorio: `uv run serve.py` y listo.

## Alternativas descartadas
- **Vite/webpack + npm:** más herramientas, cientos de dependencias transitivas y un paso de compilación para algo que el navegador ya sabe hacer.
- **Un único archivo HTML:** inmantenible a partir de unas pocas centenas de líneas.

## Consecuencias
- Cero dependencias de JavaScript en tiempo de ejecución salvo three.js (verificado con `SHA256SUMS`).
- Sin minificación de nuestro código ni *tree-shaking* (three.js sí va minificado).
- La caché del navegador puede mezclar versiones tras publicar: se resuelve con la compilación con huellas de [0005](0005-compilacion-con-huellas-y-sin-conexion.md), que no cambia el código fuente.
- Biome y `node --test` se ejecutan con `npx`/Node sin instalar nada en el proyecto.
