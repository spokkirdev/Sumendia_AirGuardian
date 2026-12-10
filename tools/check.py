"""Ejecuta todas las comprobaciones del proyecto, en el mismo orden que la CI.

    uv run tools/check.py           # lint + pruebas unitarias + contrato + reproducibilidad
    uv run tools/check.py --e2e     # además, el recorrido completo en Chrome (web/ y dist/ compilado)

Requisitos: uv (Python) y Node ≥ 22 (pruebas de JS, linter de JS vía npx y E2E). Para --e2e, Chrome.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BIOME = "@biomejs/biome@2.6.10"  # versión fijada: misma en local y en la CI

STEPS: list[tuple[str, list[str], bool]] = [
    # (nombre, orden, necesita Node)
    ("Python · ruff (lint)", ["uv", "run", "ruff", "check", "."], False),
    ("Python · ruff (formato)", ["uv", "run", "ruff", "format", "--check", "."], False),
    ("Python · pytest (análisis, contrato, seguridad)", ["uv", "run", "pytest"], False),
    ("CSP · hash del importmap", ["uv", "run", "tools/csp.py", "--check"], False),
    ("JS · biome (lint)", ["npx", "--yes", BIOME, "lint", "--error-on-warnings"], True),
    ("JS · node --test", ["node", "--test", "tests/js/*.test.mjs"], True),
    ("Datos · reproducibles", ["uv", "run", "analysis/analyze.py"], False),
    ("Datos · sin cambios", ["git", "diff", "--exit-code", "--stat", "--", "web/data"], False),
    ("Compilación · dist/ con huellas", ["uv", "run", "tools/build.py"], False),
]
E2E = [
    ("E2E · Chrome sin interfaz (web/)", ["node", "tests/e2e/smoke.mjs"], True),
    ("E2E · versión compilada (dist/)", ["node", "tests/e2e/smoke.mjs", "--dir", "dist"], True),
]


def run(name: str, cmd: list[str]) -> bool:
    print(f"\n▶ {name}", flush=True)
    t0 = time.perf_counter()
    exe = shutil.which(cmd[0]) or cmd[0]  # en Windows, npx es npx.cmd
    quiet = name.startswith("Datos · reproducibles")
    res = subprocess.run([exe, *cmd[1:]], cwd=ROOT, capture_output=quiet, text=True)
    ok = res.returncode == 0
    print(f"{'✔' if ok else '✘'} {name} ({time.perf_counter() - t0:.1f} s)", flush=True)
    if not ok and quiet:
        print(res.stdout[-2000:], res.stderr[-2000:])
    return ok


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--e2e", action="store_true", help="incluye las pruebas E2E en Chrome")
    args = ap.parse_args()
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")

    has_node = shutil.which("node") is not None
    steps = STEPS + (E2E if args.e2e else [])
    failed, skipped = [], []
    for name, cmd, needs_node in steps:
        if needs_node and not has_node:
            skipped.append(name)
            print(f"\n– {name}: omitido (no hay Node.js)")
            continue
        if not run(name, cmd):
            failed.append(name)

    print("\n" + "─" * 60)
    if skipped:
        print(f"Omitidos: {', '.join(skipped)}")
    if failed:
        print(f"FALLAN {len(failed)}: {', '.join(failed)}")
        return 1
    print(f"Todo correcto ({len(steps) - len(skipped)} comprobaciones)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
