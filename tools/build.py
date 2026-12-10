"""Compila la web para publicarla: copia web/ en dist/ con huellas de contenido en cada recurso.

En desarrollo, serve.py manda «no-store» y el navegador siempre pide la última versión. En un hosting
real los archivos se guardan en caché, y tras publicar una versión nueva un visitante podría mezclar
módulos viejos y nuevos. Este paso lo evita sin bundler ni npm:

  * Cada recurso lleva ?v=<huella> (los 10 primeros caracteres del SHA-256 de su contenido): si el
    archivo cambia, cambia su URL; si no, la caché sigue valiendo.
  * Los módulos ES se importan entre sí con rutas relativas. El importmap de index.html los remapea
    todos (cada URL de módulo → la misma URL con ?v=…), así que no hay que tocar el código fuente.
    También los complementos de three.js («three/addons/…») y sus importaciones internas.
  * index.html (scripts, estilos, precargas) y fonts.css (fuentes) apuntan a las URL con huella.
  * Se recalcula el hash del importmap en la CSP (tools/csp.py).
  * build-manifest.json enumera los archivos publicados y sus huellas.
  * Sin conexión: marca index.html con <meta name="ag-build"> (main.js registra entonces sw.js) y
    rellena en sw.js la versión y la lista de recursos que se guardan en la primera visita.

La salida es determinista: compilar dos veces los mismos archivos da los mismos bytes.

    uv run tools/build.py                 # web/ → dist/
    uv run tools/build.py --out otra/     # otra carpeta de salida
    uv run serve.py --dir dist            # probar la versión compilada
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from csp import IMPORTMAP, with_hash

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "web"
HASH_LEN = 10
ADDONS = "vendor/three/examples/jsm/"
THREE = "vendor/three/build/three.min.js"
SW = "sw.js"
# Referencias a reescribir en index.html (atributos src/href relativos, sin «http»)
ATTR = re.compile(r'(<(?:script|link)\b[^>]*?\s(?:src|href)=")(?!https?:|data:|#)([^"?]+)(")')
CSS_URL = re.compile(r"url\((?!data:|https?:)([^)?]+)\)")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:HASH_LEN]


def write(path: Path, text: str) -> None:
    path.write_bytes(text.encode("utf-8"))  # bytes: LF en todas las plataformas


def build(src: Path = SRC, out: Path = ROOT / "dist") -> dict:
    if out.resolve() == src.resolve():
        raise ValueError("La salida no puede ser la carpeta de origen")
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(src, out)

    # 1) fonts.css apunta a las fuentes con huella (antes de calcular la huella del propio CSS)
    for css in sorted(out.glob("css/*.css")):
        text = css.read_text(encoding="utf-8")

        def css_ref(m: re.Match, css: Path = css) -> str:
            target = (css.parent / m.group(1)).resolve()
            return f"url({m.group(1)}?v={digest(target)})" if target.is_file() else m.group(0)

        write(css, CSS_URL.sub(css_ref, text))

    files = {p.relative_to(out).as_posix(): digest(p) for p in sorted(out.rglob("*")) if p.is_file()}
    versioned = lambda rel: f"./{rel}?v={files[rel]}"  # noqa: E731
    # versión de la compilación: huella de todo salvo lo que se reescribe después (index.html y sw.js)
    version = hashlib.sha256(
        json.dumps({k: v for k, v in files.items() if k not in ("index.html", SW)}, sort_keys=True).encode()
    ).hexdigest()[:HASH_LEN]

    # 2) importmap: todos los módulos (propios y complementos de three.js) con su huella
    modules = [rel for rel in files if rel.endswith(".js") and rel.startswith(("js/", ADDONS))]
    imports: dict[str, str] = {"three": versioned(THREE)}
    for rel in modules:
        if rel.startswith(ADDONS):
            imports["three/addons/" + rel[len(ADDONS) :]] = versioned(rel)
    for rel in modules:
        imports[f"./{rel}"] = versioned(rel)
    importmap = json.dumps({"imports": imports}, ensure_ascii=False, separators=(",", ":"))

    # 3) index.html: importmap (una línea), referencias con huella y CSP recalculada
    index = out / "index.html"
    html = index.read_text(encoding="utf-8")
    html, n = IMPORTMAP.subn(lambda _m: f'<script type="importmap">{importmap}</script>', html)
    if n != 1:
        raise ValueError("index.html debe tener exactamente un importmap")

    page_refs: list[str] = []  # recursos que pide index.html (para el service worker)

    def attr_ref(m: re.Match) -> str:
        rel = m.group(2)
        if rel not in files:
            return m.group(0)
        page_refs.append(f"./{rel}?v={files[rel]}")
        return f"{m.group(1)}{rel}?v={files[rel]}{m.group(3)}"

    html = ATTR.sub(attr_ref, html)
    html = html.replace("</head>", f'<meta name="ag-build" content="{version}">\n</head>', 1)
    write(index, with_hash(html))
    files["index.html"] = digest(index)

    # 4) service worker: versión y recursos para la primera visita (página, módulos, estilos, fuentes,
    #    datos e iconos; no las fuentes sin minificar de three.js, que la web no usa)
    precache = ["./", "./data/model.json", *sorted(set(imports.values()))]
    precache += sorted(set(page_refs))
    for css in sorted(out.glob("css/*.css")):
        rels = re.findall(r"url\(\.\./([^)?]+)\?v=", css.read_text(encoding="utf-8"))
        precache += sorted(f"./{rel}?v={files[rel]}" for rel in rels if rel in files)
    # iconos del manifiesto de la aplicación: el navegador los pide sin huella
    app_manifest = json.loads((out / "manifest.webmanifest").read_text(encoding="utf-8"))
    precache += sorted({f"./{i['src']}" for i in app_manifest.get("icons", []) if i["src"] in files})
    precache = list(dict.fromkeys(precache))  # sin duplicados, en orden
    sw = out / SW
    text = sw.read_text(encoding="utf-8").replace("__AG_VERSION__", version)
    text = text.replace("/* __AG_PRECACHE__ */ []", json.dumps(precache, ensure_ascii=False, indent=1))
    write(sw, text)
    files[SW] = digest(sw)

    manifest = {"version": version, "files": files, "precache": precache}
    text = json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True)
    write(out / "build-manifest.json", text + "\n")
    return manifest


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # Windows: consola cp1252
        stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=ROOT / "dist", help="carpeta de salida (por defecto, dist/)")
    args = ap.parse_args()
    out = args.out if args.out.is_absolute() else (Path.cwd() / args.out)
    manifest = build(out=out)
    print(f"Compilado en {out} · versión {manifest['version']} · {len(manifest['files'])} archivos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
