"""Servidor local de Air Guardian.

Uso:  uv run serve.py            (abre http://localhost:8000)
      uv run serve.py --port 9000 --no-browser
      uv run serve.py --lan        (también accesible desde el móvil en la misma red wifi)
      uv run serve.py --dir dist   (sirve otra carpeta, p. ej. la versión compilada)
"""

from __future__ import annotations

import argparse
import functools
import http.server
import socket
import threading
import webbrowser
from pathlib import Path
from typing import ClassVar

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    """Archivos estáticos con tipos MIME correctos, cabeceras de seguridad y sin caché (desarrollo)."""

    extensions_map: ClassVar[dict[str, str]] = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
    }

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Cache-Control", "no-store")  # en local, cada recarga ve el último cambio
        super().end_headers()

    def list_directory(self, path):
        """Sin listados de carpetas: solo se sirven archivos."""
        self.send_error(404, "No encontrado")
        return None

    def log_message(self, format: str, *args) -> None:
        # solo errores: el registro de cada petición tapa los mensajes útiles
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)


def main() -> None:
    ap = argparse.ArgumentParser(description="Sirve la carpeta web/ en local")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument(
        "--lan", action="store_true", help="escucha en la red local para probar en móvil o tableta"
    )
    ap.add_argument("--dir", type=Path, default=WEB, help="carpeta a servir (por defecto web/)")
    args = ap.parse_args()

    root = args.dir.resolve()
    if not (root / "data" / "model.js").exists():
        raise SystemExit(f"Falta {root.name}/data/model.js. Ejecuta antes: uv run analysis/analyze.py")

    handler = functools.partial(Handler, directory=str(root))
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    with http.server.ThreadingHTTPServer((host, args.port), handler) as httpd:
        url = f"http://localhost:{args.port}/"
        print(f"Air Guardian en {url}  (Ctrl+C para parar)")
        if args.lan:
            print(f"Desde otro dispositivo de la misma red wifi: http://{lan_ip()}:{args.port}/")
            print(
                "Aviso: cualquier equipo de esta red puede abrir la web mientras el servidor esté en marcha."
            )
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
