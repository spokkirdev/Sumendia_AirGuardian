"""Contrato de datos Python → JS (web/data/model.json): estructura y paridad de la inferencia."""

from __future__ import annotations

import json
import re
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from sklearn.tree import DecisionTreeRegressor

import analyze


def walk(nodes: list[dict], x: list[float]) -> float:
    """La misma regla que web/js/model.js: x[f] <= t → izquierda."""
    i = 0
    while nodes[i]["f"] != -1:
        n = nodes[i]
        i = n["l"] if x[n["f"]] <= n["t"] else n["r"]
    return nodes[i]["v"]


def test_claves_de_primer_nivel(data):
    assert {"source", "ranges", "patterns", "model"} <= set(data)
    assert data["model"]["features"] == analyze.FEATURES


def test_arbol_bien_formado(data):
    nodes = data["model"]["nodes"]
    seen = set()
    stack = [0]
    while stack:
        i = stack.pop()
        assert i not in seen, "el árbol tiene un ciclo"
        seen.add(i)
        n = nodes[i]
        if n["f"] == -1:
            assert n["l"] == n["r"] == -1 and n["t"] is None
        else:
            assert 0 <= n["f"] < len(data["model"]["features"])
            assert isinstance(n["t"], float | int)
            stack += [n["l"], n["r"]]
    assert seen == set(range(len(nodes))), "hay nodos inalcanzables"


def test_model_js_envuelve_model_json(root):
    js = (root / "web" / "data" / "model.js").read_text(encoding="utf-8")
    raw = (root / "web" / "data" / "model.json").read_text(encoding="utf-8")
    assert js == f"window.AG_DATA = {raw};\n"


@pytest.fixture(scope="module")
def sklearn_model(df):
    cut = int(len(df) * 0.8)
    tr = df.iloc[:cut]
    model = DecisionTreeRegressor(max_depth=5, random_state=analyze.SEED)
    return model.fit(tr[analyze.FEATURES], tr[analyze.TARGET])


@pytest.fixture(scope="module")
def cases(df):
    """Todas las horas reales + 20.000 combinaciones aleatorias del rango de la interfaz."""
    rng = np.random.default_rng(0)
    n = 20_000
    rand = np.column_stack(
        [rng.integers(0, 24, n), rng.uniform(-19, 42, n), 0.45 * (400 / 0.45) ** rng.uniform(0, 1, n)]
    )
    return np.vstack([df[analyze.FEATURES].to_numpy(dtype=float), rand])


def test_paridad_recorrido_json_vs_sklearn(data, sklearn_model, cases):
    ref = sklearn_model.predict(pd.DataFrame(cases, columns=analyze.FEATURES))
    ours = np.array([walk(data["model"]["nodes"], row) for row in cases])
    # el JSON redondea los valores de las hojas a 2 decimales
    assert np.abs(ref - ours).max() <= 0.005 + 1e-9


NODE_SCRIPT = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [root, casesPath] = process.argv.slice(1);
globalThis.AG_DATA = JSON.parse(readFileSync(root + '/web/data/model.json', 'utf8'));
const m = await import(pathToFileURL(root + '/web/js/model.js').href);
const cases = JSON.parse(readFileSync(casesPath, 'utf8'));
process.stdout.write(JSON.stringify(cases.map(([h, t, w]) => m.predict(h, t, w))));
"""


@pytest.mark.skipif(shutil.which("node") is None, reason="hace falta Node.js para ejecutar model.js")
def test_paridad_model_js_vs_sklearn(root, tmp_path, sklearn_model, cases):
    """Ejecuta el web/js/model.js real con Node y lo compara con scikit-learn."""
    sample = cases[::7]
    path = tmp_path / "cases.json"
    path.write_text(json.dumps(sample.tolist()), encoding="utf-8")
    out = subprocess.run(
        ["node", "--input-type=module", "-e", NODE_SCRIPT, str(root), str(path)],
        capture_output=True,
        text=True,
        check=True,
    )
    js = np.array(json.loads(out.stdout))
    ref = sklearn_model.predict(pd.DataFrame(sample, columns=analyze.FEATURES))
    assert np.abs(ref - js).max() <= 0.005 + 1e-9


def test_meta_del_contrato(data, root):
    meta = data["meta"]
    assert meta["schema_version"] == analyze.SCHEMA_VERSION
    assert meta["csv_sha256"] == analyze.CSV_SHA256
    assert {"scikit-learn", "pandas", "numpy"} <= set(meta["libraries"])


def test_python_y_js_comparten_version_y_variables(root):
    """web/js/contract.js y analyze.py deben declarar la misma versión de esquema y las mismas variables."""
    js = (root / "web" / "js" / "contract.js").read_text(encoding="utf-8")
    version = re.search(r"export const SCHEMA_VERSION = (\d+);", js)
    features = re.search(r"export const SUPPORTED_FEATURES = (\[[^\]]*\]);", js)
    assert version and int(version.group(1)) == analyze.SCHEMA_VERSION
    assert features and json.loads(features.group(1).replace("'", '"')) == analyze.FEATURES
