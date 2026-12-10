# Air Guardian

Una ciudad 3D interactiva que muestra cómo cambiaría el PM2.5 estimado en Pekín según la hora, la temperatura y el viento acumulado.

- **Demo:** https://spokkirdev.github.io/Sumendia_AirGuardian/
- **Repositorio:** https://github.com/spokkirdev/Sumendia_AirGuardian

## Cómo arrancarlo

1. Instala [uv](https://docs.astral.sh/uv/) (no hace falta tener Python):
   ```bash
   # macOS / Linux
   curl -LsSf https://astral.sh/uv/install.sh | sh
   # Windows (PowerShell)
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
   ```
2. Clona el repositorio y entra en la carpeta:
   ```bash
   git clone https://github.com/spokkirdev/Sumendia_AirGuardian.git
   cd Sumendia_AirGuardian
   ```
3. Instala Python 3.12 y las dependencias exactas de `uv.lock`: `uv sync`
4. (Opcional) Repite el análisis y regenera el modelo de la web (`web/data/`): `uv run analysis/analyze.py`
5. Arranca la web: `uv run serve.py` y abre **http://localhost:8000** (se abre solo). Necesita un navegador con WebGL.

## Hallazgo del análisis

El viento acumulado es lo que más limpia el aire: con calma (**Iws < 5**) la media de PM2.5 es **120,9 µg/m³**; con **Iws ≥ 50** baja a **41,1 µg/m³**, **2,9 veces menos**. La hora pesa poco: pico a la 1 h (113,7) y valle a las 15 h (85,5).

## Técnica elegida y su error

`DecisionTreeRegressor(max_depth=5, random_state=42)` con `hour`, `TEMP` e `Iws` (tras `dropna` de `pm2.5`: 41.757 horas). Split cronológico 80/20: entrena con 2010 → ene 2014 y prueba con el resto de 2014. **MAE en prueba: 64,22 µg/m³** (R² 0,146), frente a 69,52 si se predice siempre la media. El árbol se exporta a JSON y se recorre en JavaScript con la misma regla que scikit-learn.

## Limitaciones

- Poder predictivo bajo (R² ≈ 0,15): capta tendencias, no episodios; por encima de 150 µg/m³ el MAE sube a 130,8.
- Árbol de 32 hojas: la estimación va a escalones y algunos cambios no la mueven.
- Iws es viento acumulado, no velocidad; algunas combinaciones no son físicas o casi no tienen datos.
- Una sola estación (Embajada de EE. UU.), 2010–2014. Es una simulación, no un pronóstico ni una alerta sanitaria.

## Herramientas de IA

**Claude Code** (Anthropic) para construir los prototipos y probar ideas rápido: script de análisis, frontend 3D en Three.js, pruebas y revisión con capturas automáticas. Todo lo generado lo revisamos y decidimos nosotros.

## Reparto del trabajo

Trabajo 100 % conjunto de Asier y Alicia, en llamada durante todo el proyecto, con todas las decisiones tomadas en común.

## Datos y licencia

- Datos: Song Chen, *Beijing PM2.5 Data*, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (DOI 10.24432/C5JS49). El CSV (~2 MB) va en `data/`; si falta, `analyze.py` lo descarga y verifica su huella.
- [three.js](https://threejs.org) r186 (MIT) y fuentes OFL incluidas en `web/` (sin peticiones a terceros).

## Estructura

```
analysis/analyze.py   análisis, árbol y MAE → web/data/model.json
data/                 CSV original
web/                  la web estática (se publica en GitHub Pages)
serve.py              servidor local
tools/, tests/        comprobaciones (uv run tools/check.py) y pruebas
```
