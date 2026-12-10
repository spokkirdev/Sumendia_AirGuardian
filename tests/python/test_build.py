"""Compilación para publicar (tools/build.py): huellas, importmap completo, CSP y determinismo."""

from __future__ import annotations

import json
import re

import build
import pytest

import csp


@pytest.fixture(scope="module")
def dist(tmp_path_factory):
    out = tmp_path_factory.mktemp("dist")
    manifest = build.build(out=out)
    return out, manifest


def test_determinista(dist, tmp_path):
    out, manifest = dist
    again = build.build(out=tmp_path / "otra")
    assert again == manifest
    for rel in manifest["files"]:
        assert (out / rel).read_bytes() == (tmp_path / "otra" / rel).read_bytes(), rel


def test_no_toca_el_origen(root):
    with pytest.raises(ValueError):
        build.build(out=root / "web")


def test_csp_valida(dist):
    out, _ = dist
    html = (out / "index.html").read_text(encoding="utf-8")
    assert csp.with_hash(html) == html, "el hash del importmap en la CSP no corresponde"
    assert "\n" not in csp.IMPORTMAP.search(html).group(1), "el importmap debe ir en una línea"


def test_importmap_cubre_todos_los_modulos(dist):
    out, manifest = dist
    html = (out / "index.html").read_text(encoding="utf-8")
    imports = json.loads(csp.IMPORTMAP.search(html).group(1))["imports"]
    modules = [r for r in manifest["files"] if r.endswith(".js") and r.startswith(("js/", build.ADDONS))]
    assert len(modules) > 20
    for rel in modules:
        assert imports[f"./{rel}"] == f"./{rel}?v={manifest['files'][rel]}", rel
    assert imports["three"].startswith(f"./{build.THREE}?v=")
    assert imports["three/addons/postprocessing/EffectComposer.js"].endswith(
        f"?v={manifest['files'][build.ADDONS + 'postprocessing/EffectComposer.js']}"
    )


def test_referencias_con_huella_correcta(dist):
    """Cada ?v= de index.html y de los CSS apunta a un archivo real y coincide con su contenido."""
    out, _ = dist
    refs = []
    html = (out / "index.html").read_text(encoding="utf-8")
    refs += [(out, m) for m in re.findall(r'(?:src|href)="([^"]+\?v=[0-9a-f]+)"', html)]
    for css in out.glob("css/*.css"):
        text = css.read_text(encoding="utf-8")
        refs += [(css.parent, m) for m in re.findall(r"url\(([^)]+\?v=[0-9a-f]+)\)", text)]
    assert len(refs) >= 15
    for base, ref in refs:
        path, v = ref.split("?v=")
        target = (base / path).resolve()
        assert target.is_file(), ref
        assert build.digest(target) == v, ref
    # y ninguna referencia local se quedó sin huella
    bare = re.findall(r'<(?:script|link)\b[^>]*?\s(?:src|href)="(?!https?:)([^"?]+)"', html)
    assert bare == [], bare


def test_manifiesto(dist):
    out, manifest = dist
    on_disk = {p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()} - {"build-manifest.json"}
    assert set(manifest["files"]) == on_disk
    assert re.fullmatch(r"[0-9a-f]{10}", manifest["version"])


def test_sin_conexion(dist, root):
    """La compilación marca index.html y rellena sw.js; la precarga apunta a archivos reales."""
    out, manifest = dist
    html = (out / "index.html").read_text(encoding="utf-8")
    assert f'<meta name="ag-build" content="{manifest["version"]}">' in html
    sw = (out / "sw.js").read_text(encoding="utf-8")
    assert f"const VERSION = '{manifest['version']}';" in sw
    assert "__AG_" not in sw
    pre = manifest["precache"]
    assert pre[:2] == ["./", "./data/model.json"] and len(pre) == len(set(pre))
    for ref in pre[2:]:
        if "?v=" not in ref:  # iconos del manifiesto (el navegador los pide sin huella)
            assert ref[2:] in manifest["files"], ref
            continue
        rel, v = ref[2:].split("?v=")
        assert manifest["files"][rel] == v, ref
    assert "./icon.svg" in pre
    assert f"./{build.THREE}?v={manifest['files'][build.THREE]}" in pre
    assert not any("three.module.js" in r or "three.core.js" in r for r in pre)
    # en desarrollo (web/) el service worker no está marcado ni rellenado: main.js no lo registra
    assert "ag-build" not in (root / "web" / "index.html").read_text(encoding="utf-8")
    assert "__AG_VERSION__" in (root / "web" / "sw.js").read_text(encoding="utf-8")
