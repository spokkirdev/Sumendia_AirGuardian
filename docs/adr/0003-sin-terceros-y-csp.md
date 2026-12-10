# 0003 · Ninguna petición a terceros, con CSP estricta

**Estado:** aceptada (fase 1, 2026-12-10).

## Contexto
La primera versión cargaba las fuentes de Google Fonts: cada visitante enviaba su IP a un tercero. El público son directivos de una empresa, y el proyecto aspira a uso profesional.

## Decisión
Todo se sirve desde el propio sitio: three.js (`web/vendor/`) y las fuentes (`web/fonts/`, subconjunto latino, OFL). Una **Content-Security-Policy** en `<meta>` solo permite recursos propios; el importmap en línea se autoriza por su **hash SHA-256** (`tools/csp.py`). Nada de manejadores en línea (`onclick=`) ni de `innerHTML` con datos sin escapar (`esc()`).

## Alternativas descartadas
- **CDN para three.js:** dependencia externa, punto de fallo y fuga de datos de navegación.
- **CSP por cabecera HTTP:** mejor en teoría, pero GitHub Pages no permite cabeceras; la `<meta>` funciona en cualquier hosting estático.

## Consecuencias
- Las pruebas fallan si aparece cualquier URL de terceros en HTML/CSS/JS o una sola petición externa en la E2E.
- Editar el importmap obliga a recalcular el hash (`uv run tools/csp.py`); la compilación lo hace sola.
- `style-src` necesita `'unsafe-inline'` por los estilos que pone JavaScript (posiciones, colores); no afecta a la ejecución de scripts.
