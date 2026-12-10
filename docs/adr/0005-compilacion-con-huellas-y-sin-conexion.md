# 0005 · Compilación con huellas de contenido y service worker solo en la versión publicada

**Estado:** aceptada (fases 4 y 5, 2026-12-10).

## Contexto
Sin bundler ([0001](0001-web-estatica-sin-bundler.md)), las URL de los archivos no cambian entre versiones. Un hosting con caché podía servir a un visitante módulos viejos junto a otros nuevos. Además, se quería que la web funcionase sin conexión en una presentación.

## Decisión
`tools/build.py` (biblioteca estándar de Python) copia `web/` en `dist/` y añade a cada URL una **huella de contenido** (`?v=` + 10 caracteres del SHA-256). Como los módulos se importan con rutas relativas, el **importmap** remapea cada URL de módulo a su versión con huella: el código fuente no cambia. Se recalcula el hash de la CSP. En `dist/`, `index.html` lleva `<meta name="ag-build">` y `main.js` registra **`sw.js`**, al que la compilación añade la versión y la lista de recursos para la primera visita.

## Alternativas descartadas
- **Nombres de archivo con huella (`app.3f2a.js`):** obligaría a reescribir los `import` de cada módulo.
- **Service worker también en desarrollo:** serviría archivos viejos mientras se programa.
- **Workbox u otra librería:** dependencia externa para unas 40 líneas.

## Consecuencias
- Publicar = `uv run tools/build.py` y subir `dist/` (la CI lo hace). `web/` sigue funcionando tal cual en local y en la rama `gh-pages`, solo que sin huellas ni modo sin conexión.
- Si se añade un tipo de referencia nueva en `index.html` o en CSS, hay que comprobar que `build.py` la reescribe (`test_build.py` falla si queda alguna sin huella).
- La E2E recorre también `dist/`, exige que todo recurso propio lleve huella y prueba el modo sin conexión apagando el servidor.
- Los recursos con huella se tratan como inmutables (primero la caché); la página, con primero la red, para ver siempre la última versión.
