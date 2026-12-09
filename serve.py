"""Servidor local de Air Guardian.

Uso:  uv run serve.py            (abre http://localhost:8000)
      uv run serve.py --port 9000 --no-browser
      uv run serve.py --lan        (también accesible desde el móvil en la misma red wifi)
"""

import argparse
import functools
import http.server
import socket
import threading
import webbrowser
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"


def main() -> None:
    ap = argparse.ArgumentParser(description="Sirve la carpeta web/ en local")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--lan", action="store_true", help="escucha en la red local para probar en móvil o tableta")
    args = ap.parse_args()

    if not (WEB / "data" / "model.js").exists():
        raise SystemExit("Falta web/data/model.js. Ejecuta antes: uv run analysis/analyze.py")

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB))
    http.server.SimpleHTTPRequestHandler.extensions_map.update({
        ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
    })
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    with http.server.ThreadingHTTPServer((host, args.port), handler) as httpd:
        url = f"http://localhost:{args.port}/"
        print(f"Air Guardian en {url}  (Ctrl+C para parar)")
        if args.lan:
            print(f"Desde otro dispositivo de la misma red wifi: http://{lan_ip()}:{args.port}/")
        if not args.no_browser:
            threading.Timer(0.8, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor detenido.")


def lan_ip() -> str:
    """IP de este equipo en la red local (sin enviar nada: solo elige la interfaz de salida)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


if __name__ == "__main__":
    main()
