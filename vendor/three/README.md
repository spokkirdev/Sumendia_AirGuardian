# three.js r186 (incluido en el repositorio)

- **Origen:** paquete npm `three@0.186.0` (https://unpkg.com/three@0.186.0/). Licencia MIT (`LICENSE`).
- **Archivos sin modificar:** `build/three.module.js`, `build/three.core.js`, `examples/jsm/**` y `LICENSE`.
  Verificados byte a byte contra el paquete publicado el 2026-12-10.
- **Archivo derivado:** `build/three.min.js`, el único que carga la web (importmap de `index.html`).
  Se genera así, con la versión de esbuild fijada para que el resultado sea idéntico:

  ```bash
  npx --yes esbuild@0.25.0 web/vendor/three/build/three.module.js --bundle --minify --format=esm \
    --legal-comments=none \
    "--banner:js=/* three.js r186 · MIT · https://threejs.org · minificado con esbuild a partir de three.module.js + three.core.js */" \
    --outfile=web/vendor/three/build/three.min.js
  ```

- **Integridad:** `SHA256SUMS` guarda la huella de cada archivo. Las pruebas (`uv run pytest`) fallan si alguno cambia.
  Para actualizar three.js: descargar la nueva versión, regenerar `three.min.js` con el comando anterior,
  regenerar `SHA256SUMS` y revisar los cambios de la API en las notas de la versión.

  ```bash
  cd web/vendor/three && find . -type f ! -name README.md ! -name SHA256SUMS | sort | xargs sha256sum | sed 's/ \*\.\// /; s/  \.\// /' > SHA256SUMS
  ```
