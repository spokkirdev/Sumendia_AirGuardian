"""Datos compartidos por las pruebas: se cargan y entrenan una sola vez por sesión."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "analysis"))
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT))

import analyze  # noqa: E402


@pytest.fixture(scope="session")
def root() -> Path:
    return ROOT


@pytest.fixture(scope="session")
def loaded():
    """(DataFrame limpio y ordenado, filas originales)."""
    return analyze.load()


@pytest.fixture(scope="session")
def df(loaded):
    return loaded[0]


@pytest.fixture(scope="session")
def trained(df):
    return analyze.train(df)


@pytest.fixture(scope="session")
def data() -> dict:
    """El contrato publicado: web/data/model.json."""
    return json.loads((ROOT / "web" / "data" / "model.json").read_text(encoding="utf-8"))
