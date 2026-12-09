"""Seguridad e integridad de lo que se publica: dependencias, CSP, terceros y servidor local."""

from __future__ import annotations

import functools
import hashlib
import http.server
import re
import threading
import urllib.error
import urllib.request

import pytest

import csp
import serve


def test_three_js_coincide_con_sus_huellas(root):
    vendor = root / "web" / "vendor" / "three"
    lines = (vendor / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    assert lines, "SHA256SUMS vacío"
    listed = set()
    for line in lines:
        digest, name = line.split(maxsplit=1)
        listed.add(name)
        actual = hashlib.sha256((vendor / name).read_bytes()).hexdigest()
        assert actual == digest, f"{name} ha cambiado: revisa web/vendor/three/README.md"
    on_disk = {
        p.relative_to(vendor).as_posix()
        for p in vendor.rglob("*")
        if p.is_file() and p.name not in {"README.md", "SHA256SUMS"}
    }
    assert on_disk == listed, "hay archivos de three.js sin huella (o huellas sin archivo)"


def test_csp_autoriza_el_importmap_actual(root):
    html = (root / "web" / "index.html").read_text(encoding="utf-8")
    assert csp.with_hash(html) == html, "ejecuta: uv run tools/csp.py"


def test_csp_restrictiva(root):
    html = (root / "web" / "index.html").read_text(encoding="utf-8")
    policy = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html).group(1)
    assert "default-src 'self'" in policy
    assert "object-src 'none'" in policy
    script_src = re.search(r"script-src ([^;]+)", policy).group(1)
    assert "'unsafe-inline'" not in script_src and "'unsafe-eval'" not in script_src


def test_sin_recursos_de_terceros(root):
    """Nada se carga desde otro dominio (privacidad: ni fuentes, ni CDN, ni analítica)."""
    web = root / "web"
    pattern = re.compile(
        r"""(?:src|href)\s*=\s*["']https?://|url\(\s*["']?https?://|import\s*\(?\s*["']https?://"""
    )
    offenders = []
    for path in [web / "index.html", *web.glob("css/*.css"), *web.glob("js/**/*.js")]:
        if pattern.search(path.read_text(encoding="utf-8")):
            offenders.append(path.relative_to(root).as_posix())
    assert not offenders, f"recursos externos en: {offenders}"


def test_sin_manejadores_en_linea(root):
    html = (root / "web" / "index.html").read_text(encoding="utf-8")
    assert not re.search(r"\son[a-z]+\s*=", html), "la CSP bloquea onclick=… y similares"


@pytest.fixture(scope="module")
def server(root):
    handler = functools.partial(serve.Handler, directory=str(root / "web"))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


def test_servidor_cabeceras_de_seguridad(server):
    with urllib.request.urlopen(server + "/") as r:
        assert r.status == 200
        assert r.headers["X-Content-Type-Options"] == "nosniff"
        assert r.headers["Cache-Control"] == "no-store"


def test_servidor_sin_listado_de_carpetas(server):
    with pytest.raises(urllib.error.HTTPError) as e:
        urllib.request.urlopen(server + "/js/")
    assert e.value.code == 404


def test_servidor_tipos_mime(server):
    for path, mime in [("/js/main.js", "text/javascript"), ("/fonts/caveat.woff2", "font/woff2")]:
        with urllib.request.urlopen(server + path) as r:
            assert r.headers["Content-Type"].startswith(mime)


def test_servidor_no_sale_de_la_carpeta(server):
    with pytest.raises(urllib.error.HTTPError):
        urllib.request.urlopen(server + "/../pyproject.toml")
