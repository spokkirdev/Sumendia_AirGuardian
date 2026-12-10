"""Pipeline de análisis: limpieza, patrones, entrenamiento y reproducibilidad de la exportación."""

from __future__ import annotations

import numpy as np

import analyze


def test_limpieza_quita_solo_pm25_vacio(loaded):
    df, n_raw = loaded
    assert n_raw == 43_824
    assert len(df) == 41_757
    assert df[analyze.TARGET].notna().all()
    assert df["date"].is_monotonic_increasing


def test_patrones_basicos(df):
    p = analyze.patterns(df)
    assert [r["key"] for r in p["by_hour"]] == list(range(24))
    assert sum(r["n"] for r in p["by_hour"]) == len(df)
    assert abs(sum(r["pct"] for r in p["hist"]) - 100) < 0.5
    h = p["headlines"]
    # el hallazgo principal: la calma es mucho más turbia que el viento sostenido
    assert h["calm_mean"] > 2 * h["windy_mean"]
    assert 0 <= h["peak_hour"] <= 23 and 0 <= h["low_hour"] <= 23
    # los tramos de viento están en orden y la media baja al subir Iws
    means = [r["mean"] for r in p["by_iws"]]
    assert means[0] > means[-1]


def test_split_cronologico_80_20(trained):
    s = trained["split"]
    total = s["train_rows"] + s["test_rows"]
    assert s["train_rows"] == int(total * 0.8)
    assert s["train_to"] <= s["test_from"]


def test_el_arbol_mejora_las_referencias(trained):
    m = trained["metrics"]
    assert m["mae"] < m["mae_baseline_mean"]
    assert m["mae"] < m["mae_baseline_median"]
    assert m["mae"] < m["mae_baseline_hour"]
    assert 0 < m["r2"] < 1


def test_importancias_y_hojas(trained):
    imp = trained["importances"]
    assert set(imp) == set(analyze.FEATURES)
    assert abs(sum(imp.values()) - 1) < 0.01
    leaves = [n for n in trained["nodes"] if n["f"] == -1]
    assert len(leaves) == trained["n_leaves"] <= 2 ** trained["max_depth"]


def test_exportacion_reproducible(tmp_path, monkeypatch, root):
    """Regenerar los datos produce exactamente los archivos publicados (byte a byte)."""
    monkeypatch.setattr(analyze, "OUT_DIR", tmp_path)
    assert analyze.main() == 0
    for name in ("model.json", "model.js"):
        published = (root / "web" / "data" / name).read_bytes()
        msg = f"{name} no coincide con lo publicado: ejecuta uv run analysis/analyze.py"
        assert (tmp_path / name).read_bytes() == published, msg


def test_verificacion_de_integridad_del_csv():
    data = b"No,year\n"
    try:
        analyze.verified(data, "prueba")
    except ValueError as e:
        assert "integridad" in str(e)
    else:
        raise AssertionError("un CSV desconocido debería rechazarse")


def test_csv_del_repositorio_es_el_publicado(root):
    data = (root / "data" / analyze.CSV_NAME).read_bytes()
    assert analyze.fingerprint(data) == analyze.CSV_SHA256
    # la misma huella con CRLF y salto final (así lo publica UCI)
    assert analyze.fingerprint(data.replace(b"\n", b"\r\n") + b"\r\n") == analyze.CSV_SHA256


def test_semilla_fija(df):
    """Dos entrenamientos dan el mismo árbol."""
    a, b = analyze.train(df), analyze.train(df)
    assert a["nodes"] == b["nodes"]
    assert np.isclose(a["metrics"]["mae"], b["metrics"]["mae"])


def test_error_por_microclima(trained):
    """leaf_error cubre todas las hojas, reparte todas las horas de prueba y reproduce el MAE global."""
    m = trained
    leaves = {str(i) for i, n in enumerate(m["nodes"]) if n["f"] == -1}
    le = m["leaf_error"]
    assert set(le) == leaves
    assert sum(e["n"] for e in le.values()) == m["split"]["test_rows"]
    assert all((e["mae"] is None) == (e["n"] == 0) for e in le.values())
    weighted = sum(e["n"] * e["mae"] for e in le.values() if e["n"]) / m["split"]["test_rows"]
    assert abs(weighted - m["metrics"]["mae"]) < 0.1  # redondeo a 1 decimal por hoja
