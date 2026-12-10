"""
Air Guardian · análisis y modelo
================================

1. Carga el CSV de Beijing PM2.5 (UCI) — lo descarga si no está en data/.
2. Elimina las filas con pm2.5 = NA.
3. Calcula patrones (por hora, temperatura, viento acumulado, mes, dirección...).
4. Entrena DecisionTreeRegressor(max_depth=5) con hour, TEMP e Iws.
   Validación: el último 20 % cronológico se reserva como test → MAE.
5. Exporta el árbol + agregados a web/data/model.json (y model.js para abrir
   la web sin servidor).

Uso:  uv run analysis/analyze.py
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.dummy import DummyRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.tree import DecisionTreeRegressor, export_text

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
CSV_NAME = "PRSA_data_2010.1.1-2014.12.31.csv"
CSV_PATH = DATA_DIR / CSV_NAME
OUT_DIR = ROOT / "web" / "data"

UCI_ZIP = "https://archive.ics.uci.edu/static/public/381/beijing+pm2+5+data.zip"
MIRROR = "https://raw.githubusercontent.com/jbrownlee/Datasets/master/pollution.csv"
# Huella SHA-256 del contenido del CSV, normalizado (fin de línea LF y sin saltos finales): así coincide
# la copia de UCI (CRLF y salto final), la del espejo (CRLF) y la del repositorio (LF).
CSV_SHA256 = "34da912a99e1f6327ce28cddcec8deb28a80295e8d3065057dc51387f8fe2670"

# Versión del contrato de datos con la web: subirla cuando cambie algo que lee el frontend (claves,
# formato de los nodos, variables) y, a la vez, SCHEMA_VERSION en web/js/contract.js.
SCHEMA_VERSION = 2  # 2: model.leaf_error (error de prueba por hoja)

FEATURES = ["hour", "TEMP", "Iws"]
TARGET = "pm2.5"
SEED = 42


# ---------------------------------------------------------------- carga
def fingerprint(data: bytes) -> str:
    """SHA-256 del contenido, independiente del fin de línea y de los saltos finales."""
    return hashlib.sha256(data.replace(b"\r\n", b"\n").rstrip(b"\n")).hexdigest()


def verified(data: bytes, origin: str) -> bytes:
    """Rechaza un CSV descargado cuyo contenido no sea el publicado por UCI."""
    digest = fingerprint(data)
    if digest != CSV_SHA256:
        raise ValueError(f"El CSV de {origin} no supera la comprobación de integridad (SHA-256 {digest}).")
    return data


def ensure_csv() -> Path:
    """Devuelve la ruta al CSV; lo descarga (UCI → espejo) y verifica su huella si no existe."""
    if CSV_PATH.exists():
        if fingerprint(CSV_PATH.read_bytes()) != CSV_SHA256:
            print(f"· Aviso: {CSV_NAME} no coincide con la versión publicada; los resultados pueden variar.")
        return CSV_PATH
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    print("· CSV no encontrado, descargando desde UCI…")
    try:
        with urllib.request.urlopen(UCI_ZIP, timeout=60) as r:
            z = zipfile.ZipFile(io.BytesIO(r.read()))
        name = next(n for n in z.namelist() if n.endswith(".csv"))
        data = verified(z.read(name), "UCI")
    except Exception as exc:
        print(f"  UCI no disponible ({exc}); probando espejo…")
        with urllib.request.urlopen(MIRROR, timeout=60) as r:
            data = verified(r.read(), "el espejo")
    CSV_PATH.write_bytes(data)
    return CSV_PATH


def load() -> tuple[pd.DataFrame, int]:
    raw = pd.read_csv(ensure_csv())
    n_raw = len(raw)
    df = raw.dropna(subset=[TARGET]).copy()
    df["date"] = pd.to_datetime(df[["year", "month", "day", "hour"]])
    df = df.sort_values("date").reset_index(drop=True)
    return df, n_raw


# ---------------------------------------------------------------- patrones
def grouped(df: pd.DataFrame, key: str | pd.Series, label_fmt=None) -> list[dict]:
    g = df.groupby(key, observed=True)[TARGET].agg(["mean", "median", "count"])
    q = df.groupby(key, observed=True)[TARGET].quantile([0.25, 0.75]).unstack()
    out = []
    for k, row in g.iterrows():
        out.append(
            {
                "key": label_fmt(k) if label_fmt else (k.item() if hasattr(k, "item") else k),
                "mean": round(float(row["mean"]), 1),
                "median": round(float(row["median"]), 1),
                "p25": round(float(q.loc[k, 0.25]), 1),
                "p75": round(float(q.loc[k, 0.75]), 1),
                "n": int(row["count"]),
            }
        )
    return out


def patterns(df: pd.DataFrame) -> dict:
    by_hour = grouped(df, "hour")

    t_edges = list(range(-20, 45, 5))
    t_bins = pd.cut(df["TEMP"], bins=t_edges, right=False)
    by_temp = grouped(df, t_bins, lambda iv: f"{int(iv.left)}…{int(iv.right)}")
    for item, iv in zip(by_temp, sorted(t_bins.dropna().unique()), strict=True):
        item["mid"] = (iv.left + iv.right) / 2

    i_edges = [0, 2, 5, 10, 20, 40, 80, 160, 1000]
    i_bins = pd.cut(df["Iws"], bins=i_edges, right=False)
    by_iws = grouped(df, i_bins, lambda iv: f"{int(iv.left)}–{int(iv.right)}")
    for item, iv in zip(by_iws, sorted(i_bins.dropna().unique()), strict=True):
        item["lo"], item["hi"] = float(iv.left), float(iv.right)

    by_month = grouped(df, "month")
    by_year = grouped(df, "year")
    by_dir = grouped(df, "cbwd")

    # mapa hora × estación
    season = df["month"].map(
        {
            12: "Invierno",
            1: "Invierno",
            2: "Invierno",
            3: "Primavera",
            4: "Primavera",
            5: "Primavera",
            6: "Verano",
            7: "Verano",
            8: "Verano",
            9: "Otoño",
            10: "Otoño",
            11: "Otoño",
        }
    )
    hs = df.assign(season=season).pivot_table(index="season", columns="hour", values=TARGET, aggfunc="mean")
    hour_season = {s: [round(float(v), 1) for v in hs.loc[s].values] for s in hs.index}

    # histograma de pm2.5 (log-friendly)
    h_edges = [0, 12, 35, 55, 75, 115, 150, 250, 350, 500, 1000]
    counts, _ = np.histogram(df[TARGET], bins=h_edges)
    hist = [
        {"lo": h_edges[i], "hi": h_edges[i + 1], "n": int(c), "pct": round(100 * c / len(df), 1)}
        for i, c in enumerate(counts)
    ]

    # correlaciones de Spearman (robusta a la cola larga de Iws y pm2.5)
    corr = df[[*FEATURES, "DEWP", "PRES", TARGET]].corr(method="spearman")[TARGET]
    corr = {k: round(float(v), 3) for k, v in corr.items() if k != TARGET}

    # titulares
    calm = df.loc[df["Iws"] < 5, TARGET].mean()
    windy = df.loc[df["Iws"] >= 50, TARGET].mean()
    cold = df.loc[df["TEMP"] < 0, TARGET].mean()
    warm = df.loc[df["TEMP"] >= 25, TARGET].mean()
    hmax = max(by_hour, key=lambda d: d["mean"])
    hmin = min(by_hour, key=lambda d: d["mean"])
    mmax = max(by_month, key=lambda d: d["mean"])
    mmin = min(by_month, key=lambda d: d["mean"])
    worst = df.loc[df[TARGET].idxmax()]

    headlines = {
        "calm_mean": round(float(calm), 1),
        "windy_mean": round(float(windy), 1),
        "calm_vs_windy_ratio": round(float(calm / windy), 2),
        "cold_mean": round(float(cold), 1),
        "warm_mean": round(float(warm), 1),
        "peak_hour": hmax["key"],
        "peak_hour_mean": hmax["mean"],
        "low_hour": hmin["key"],
        "low_hour_mean": hmin["mean"],
        "worst_month": mmax["key"],
        "worst_month_mean": mmax["mean"],
        "best_month": mmin["key"],
        "best_month_mean": mmin["mean"],
        "overall_mean": round(float(df[TARGET].mean()), 1),
        "overall_median": round(float(df[TARGET].median()), 1),
        "max_value": int(worst[TARGET]),
        "max_date": worst["date"].strftime("%Y-%m-%d %H:00"),
        "pct_over_75": round(float((df[TARGET] > 75).mean() * 100), 1),
        "pct_over_150": round(float((df[TARGET] > 150).mean() * 100), 1),
    }

    return {
        "by_hour": by_hour,
        "by_temp": by_temp,
        "by_iws": by_iws,
        "by_month": by_month,
        "by_year": by_year,
        "by_dir": by_dir,
        "hour_season": hour_season,
        "hist": hist,
        "spearman": corr,
        "headlines": headlines,
    }


# ---------------------------------------------------------------- modelo
def tree_to_json(model: DecisionTreeRegressor) -> list[dict]:
    t = model.tree_
    nodes = []
    for i in range(t.node_count):
        leaf = t.children_left[i] == -1
        nodes.append(
            {
                "f": -1 if leaf else int(t.feature[i]),
                "t": None if leaf else round(float(t.threshold[i]), 4),
                "l": int(t.children_left[i]),
                "r": int(t.children_right[i]),
                "v": round(float(t.value[i][0][0]), 2),
                "n": int(t.n_node_samples[i]),
            }
        )
    return nodes


def train(df: pd.DataFrame) -> dict:
    cut = int(len(df) * 0.8)
    train_df, test_df = df.iloc[:cut], df.iloc[cut:]
    Xtr, ytr = train_df[FEATURES], train_df[TARGET]
    Xte, yte = test_df[FEATURES], test_df[TARGET]

    model = DecisionTreeRegressor(max_depth=5, random_state=SEED).fit(Xtr, ytr)
    pred = model.predict(Xte)

    # referencias para dar contexto al MAE
    dummy = DummyRegressor(strategy="mean").fit(Xtr, ytr)
    hour_means = train_df.groupby("hour")[TARGET].mean()
    pred_hour = test_df["hour"].map(hour_means)
    median_pred = np.full(len(yte), ytr.median())

    abs_err = np.abs(yte.values - pred)
    err_by_band = []
    for lo, hi in [(0, 35), (35, 75), (75, 150), (150, 1000)]:
        m = (yte.values >= lo) & (yte.values < hi)
        err_by_band.append({"lo": lo, "hi": hi, "n": int(m.sum()), "mae": round(float(abs_err[m].mean()), 1)})

    # error por microclima: MAE del periodo de prueba en cada hoja. Así la web puede decir «en este
    # escenario el árbol suele fallar ±X» en lugar del MAE global. Con pocas horas de prueba la cifra
    # es poco fiable: la web recurre al MAE global por debajo de un mínimo (config.js).
    leaf_of_test = model.apply(Xte)
    leaves = [i for i in range(model.tree_.node_count) if model.tree_.children_left[i] == -1]
    leaf_error = {}
    for leaf in leaves:
        m = leaf_of_test == leaf
        mae = round(float(abs_err[m].mean()), 1) if m.any() else None
        leaf_error[str(leaf)] = {"n": int(m.sum()), "mae": mae}

    # muestra para el gráfico real vs predicho (1 de cada 12 h)
    sample = test_df.iloc[::12]
    scatter = [
        [round(float(a), 1), round(float(b), 1)]
        for a, b in zip(sample[TARGET], model.predict(sample[FEATURES]), strict=True)
    ]

    print(export_text(model, feature_names=FEATURES, decimals=1, max_depth=3))

    return {
        "features": FEATURES,
        "max_depth": 5,
        "n_leaves": int(model.get_n_leaves()),
        "nodes": tree_to_json(model),
        "importances": {
            f: round(float(v), 3) for f, v in zip(FEATURES, model.feature_importances_, strict=True)
        },
        "split": {
            "train_rows": len(train_df),
            "test_rows": len(test_df),
            "train_from": train_df["date"].min().strftime("%Y-%m-%d"),
            "train_to": train_df["date"].max().strftime("%Y-%m-%d"),
            "test_from": test_df["date"].min().strftime("%Y-%m-%d"),
            "test_to": test_df["date"].max().strftime("%Y-%m-%d"),
        },
        "metrics": {
            "mae": round(float(mean_absolute_error(yte, pred)), 2),
            "r2": round(float(r2_score(yte, pred)), 3),
            "mae_train": round(float(mean_absolute_error(ytr, model.predict(Xtr))), 2),
            "mae_baseline_mean": round(float(mean_absolute_error(yte, dummy.predict(Xte))), 2),
            "mae_baseline_median": round(float(mean_absolute_error(yte, median_pred)), 2),
            "mae_baseline_hour": round(float(mean_absolute_error(yte, pred_hour)), 2),
            "test_mean": round(float(yte.mean()), 1),
            "mae_by_band": err_by_band,
        },
        "leaf_error": leaf_error,
        "scatter": scatter,
    }


def input_ranges(df: pd.DataFrame) -> dict:
    def r(col):
        q = df[col].quantile([0.01, 0.05, 0.5, 0.95, 0.99])
        return {
            "min": float(df[col].min()),
            "max": float(df[col].max()),
            "p1": float(q[0.01]),
            "p5": float(q[0.05]),
            "p50": float(q[0.5]),
            "p95": float(q[0.95]),
            "p99": float(q[0.99]),
        }

    return {"hour": {"min": 0, "max": 23}, "TEMP": r("TEMP"), "Iws": r("Iws")}


# ---------------------------------------------------------------- main
def main() -> int:
    # La consola de Windows usa cp1252 cuando la salida va a una tubería o a CI: sin esto,
    # los símbolos (≥, µ, ³) del resumen hacen fallar el script después de exportar.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    df, n_raw = load()
    print(f"· Filas originales: {n_raw:,} · sin NA en pm2.5: {len(df):,}")

    pats = patterns(df)
    mdl = train(df)

    out = {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "generator": "analysis/analyze.py",
            # sin fecha de generación a propósito: regenerar con los mismos datos da los mismos bytes
            "csv_sha256": fingerprint(CSV_PATH.read_bytes()),
            "libraries": {
                "scikit-learn": sklearn.__version__,
                "pandas": pd.__version__,
                "numpy": np.__version__,
            },
        },
        "source": {
            "dataset": "Beijing PM2.5 Data · UCI Machine Learning Repository",
            "author": "Song Chen",
            "license": "CC BY 4.0",
            "file": CSV_NAME,
            "rows_raw": n_raw,
            "rows_clean": len(df),
            "rows_dropped": n_raw - len(df),
            "from": df["date"].min().strftime("%Y-%m-%d"),
            "to": df["date"].max().strftime("%Y-%m-%d"),
        },
        "ranges": input_ranges(df),
        "patterns": pats,
        "model": mdl,
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    js = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    (OUT_DIR / "model.json").write_text(js, encoding="utf-8", newline="\n")
    (OUT_DIR / "model.js").write_text(f"window.AG_DATA = {js};\n", encoding="utf-8", newline="\n")

    m, h = mdl["metrics"], pats["headlines"]
    print("\n================ RESUMEN ================")
    print(f"MAE test (árbol, depth 5) : {m['mae']} µg/m³   R² = {m['r2']}")
    print(f"MAE baseline media        : {m['mae_baseline_mean']}")
    print(f"MAE baseline media/hora   : {m['mae_baseline_hour']}")
    print(f"Importancias              : {mdl['importances']}")
    print(
        f"Calma (Iws<5) vs viento (Iws≥50): {h['calm_mean']} vs {h['windy_mean']} "
        f"(×{h['calm_vs_windy_ratio']})"
    )
    print(
        f"Hora pico {h['peak_hour']}h = {h['peak_hour_mean']} · "
        f"hora mínima {h['low_hour']}h = {h['low_hour_mean']}"
    )
    shown = OUT_DIR.relative_to(ROOT) if OUT_DIR.is_relative_to(ROOT) else OUT_DIR
    print(f"→ exportado en {shown}/model.json y model.js")
    return 0


if __name__ == "__main__":
    sys.exit(main())
