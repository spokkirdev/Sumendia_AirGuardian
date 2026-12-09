"""Servidor local de Air Guardian.

Uso:  uv run serve.py            (abre http://localhost:8000)
      uv run serve.py --port 9000 --no-browser
"""

import argparse
import functools
import http.server
import threading
import webbrowser
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"


def main() -> None:
    ap = argparse.ArgumentParser(description="Sirve la carpeta web/ en local")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()

    if not (WEB / "data" / "model.js").exists():
        raise SystemExit("Falta web/data/model.js. Ejecuta antes: uv run analysis/analyze.py")

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB))
    http.server.SimpleHTTPRequestHandler.extensions_map[".js"] = "text/javascript"
    with http.server.ThreadingHTTPServer(("127.0.0.1", args.port), handler) as httpd:
        url = f"http://localhost:{args.port}/"
        print(f"Air Guardian en {url}  (Ctrl+C para parar)")
        if not args.no_browser:
            threading.Timer(0.8, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor detenido.")


if __name__ == "__main__":
    main()
