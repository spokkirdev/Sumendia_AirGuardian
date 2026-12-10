# 0002 · El árbol se entrena en Python y se evalúa en el navegador, con un contrato versionado

**Estado:** aceptada (2026-12-08; contrato versionado desde la fase 3).

## Contexto
La interfaz recalcula la estimación decenas de veces por segundo al arrastrar un deslizador. El enunciado sugiere `DecisionTreeRegressor(max_depth=5)` y prohíbe APIs en vivo y despliegues.

## Decisión
`analysis/analyze.py` entrena el árbol y lo exporta a `web/data/model.json` (y `model.js`) como una lista de nodos `{f, t, l, r, v, n}`. `web/js/model.js` lo recorre con la misma regla que scikit-learn (`x ≤ umbral → izquierda`). El archivo lleva `meta.schema_version`; `web/js/contract.js` declara la versión que entiende y **valida los datos al arrancar**.

## Alternativas descartadas
- **Servidor con el modelo (Flask/FastAPI):** fuera de alcance (sin despliegue) y con latencia en cada movimiento.
- **ONNX/TensorFlow.js:** dependencias pesadas para un árbol de 63 nodos.

## Consecuencias
- Hay dos implementaciones (entrenamiento en Python, inferencia en JS). Lo cubre una prueba de **paridad** que ejecuta el `model.js` real con Node frente a `sklearn.predict` en unos 62.000 casos.
- Cambiar las variables o el formato exige tocar los dos lados y subir `SCHEMA_VERSION` en `analyze.py` y `contract.js` (una prueba exige que coincidan). Historial: v1 (fase 3, `meta`), v2 (fase 5, `leaf_error`).
- Datos incompatibles producen un aviso claro («datos incompatibles» y la lista de problemas), no una escena rota.
