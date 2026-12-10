// Decisiones de diseño (no datos): umbrales del juego, escalas de la interfaz y escenarios.
// Todo número que sale del análisis vive en los datos del modelo (DATA); aquí solo hay elecciones
// de producto, agrupadas para poder ajustarlas sin buscar por el código.

/** Datos del modelo en JSON: alternativa si data/model.js no ha cargado (o una API propia, misma forma). */
export const DATA_URL = 'data/model.json';

/** Horas de prueba mínimas para fiarse del error de un microclima; por debajo se usa el MAE global. */
export const LEAF_ERROR_MIN_HOURS = 30;

/** Escenario inicial al entrar al laboratorio. */
export const INITIAL = { hour: 15, temp: 14, iws: 5.4 };

/** Escala logarítmica del viento acumulado en la interfaz (el máximo registrado es 565; se recorta a 400). */
export const IWS_RANGE = { min: 0.45, max: 400 };

/** Niebla de la ciudad: smog = ((pm − start) / span)^gamma, acotado a [0, 1]. */
export const SMOG = { start: 15, span: 170, gamma: 0.9 };

/** Fondo de escala del medidor del HUD (µg/m³). */
export const HUD_METER_MAX = 200;

/** Umbrales de las misiones. */
export const MISSIONS = {
  blueBelow: 35,   // «Cielo azul»: estimación por debajo de…
  darkAbove: 175,  // «Día gris»: estimación por encima de…
  leaves: 12,      // «Cazador de microclimas»: hojas que hay que descubrir
};

/** Escenarios rápidos de la tarjeta (los nombres están en i18n, en el mismo orden). */
export const PRESETS = [
  { hour: 23, temp: -2, iws: 0.9 },
  { hour: 15, temp: 29, iws: 25 },
  { hour: 9, temp: 2, iws: 180 },
  { hour: 22, temp: 12, iws: 0.9 },
];

/** Simulación de crisis. */
export const CRISIS = {
  targetBand: 2,       // objetivo: bajar del final de esta banda (2 = «Elevado»)
  safeBand: 1,         // las personas con síntomas cuentan por encima del final de esta banda (1 = «Moderado»)
  casesPerUnit: 10,    // personas con síntomas por hora por cada µg/m³ por encima (ilustrativo)
  simMinutesPerSecond: 1,
  // dónde busca el peor escenario: noches de invierno en calma
  search: { hours: [22, 23, 21, 0, 1, 2], temps: [-4, -6, -2, -8, 0, 2], iws: [0.9, 1.8, 2.7] },
};
