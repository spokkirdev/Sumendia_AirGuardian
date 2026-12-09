"""Mantiene el hash del importmap en la Content-Security-Policy de un index.html.

La CSP de la web solo permite scripts propios y el importmap en línea autorizado por su hash
SHA-256. Si se edita el importmap hay que actualizar el hash:

    uv run tools/csp.py            # actualiza web/index.html
    uv run tools/csp.py --check    # solo comprueba (lo usan las pruebas y la CI)
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import re
import sys
from pathlib import Path

INDEX = Path(__file__).resolve().parents[1] / "web" / "index.html"
IMPORTMAP = re.compile(r'<script type="importmap">(.*?)</script>', re.S)
SCRIPT_SRC = re.compile(r"(script-src 'self' )'[^']*'")


def importmap_hash(html: str) -> str:
    m = IMPORTMAP.search(html)
    if not m:
        raise ValueError("No hay importmap en el HTML")
    digest = hashlib.sha256(m.group(1).encode("utf-8")).digest()
    return "sha256-" + base64.b64encode(digest).decode("ascii")


def with_hash(html: str) -> str:
    """Devuelve el HTML con el hash correcto en script-src."""
    h = importmap_hash(html)
    new, n = SCRIPT_SRC.subn(lambda m: f"{m.group(1)}'{h}'", html)
    if n != 1:
        raise ValueError("La CSP no tiene la forma esperada: script-src 'self' '<hash>'")
    return new


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="no modifica: falla si el hash no coincide")
    ap.add_argument("file", nargs="?", type=Path, default=INDEX)
    args = ap.parse_args()
    html = args.file.read_text(encoding="utf-8")
    fixed = with_hash(html)
    if args.check:
        if fixed != html:
            print(f"El hash del importmap no coincide. Ejecuta: uv run tools/csp.py ({importmap_hash(html)})")
            return 1
        print("CSP correcta")
        return 0
    if fixed != html:
        args.file.write_text(fixed, encoding="utf-8", newline="\n")
        print(f"Hash actualizado: {importmap_hash(html)}")
    else:
        print("El hash ya estaba al día")
    return 0


if __name__ == "__main__":
    sys.exit(main())
