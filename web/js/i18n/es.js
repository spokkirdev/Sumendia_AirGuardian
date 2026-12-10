// Textos de la interfaz en español. Es el único sitio donde se escribe lo que lee el usuario en la
// parte dinámica (laboratorio, crisis, periódico y pizarras): para corregir un texto o traducir la web
// no hace falta tocar la lógica. Las entradas con datos son funciones que reciben valores ya calculados.
// El HTML estático de index.html todavía tiene sus propios textos (ver CLAUDE.md, pendientes).
import { fmt, hourLabel } from '../util.js';

const sign = (d) => (d < -0.5 ? '▼ −' : d > 0.5 ? '▲ +' : '= ');

export default {
  // ------------------------------------------------------------ variables del modelo
  features: {
    hour: { name: 'Hora', long: 'Hora del día', short: 'Hora', object: 'Reloj', kicker: 'Reloj de 24 h' },
    temp: { name: 'Temperatura', long: 'Temperatura', short: 'Temp.', object: 'Termómetro', kicker: 'Termómetro' },
    iws: { name: 'Viento acumulado', long: 'Viento acumulado (Iws)', short: 'Viento acum.', object: 'Acumulador eólico', kicker: 'Acumulador eólico' },
  },
  units: { pm: 'µg/m³', iws: 'm/s acum.' },
  bands: ['Aire limpio', 'Moderado', 'Elevado', 'Alto', 'Muy alto', 'Extremo'],
  // columnas del modelo en las reglas del holo-árbol (p. ej. «Viento acum. ≤ 13,8»)
  columns: {
    hour: { label: 'Hora', value: (v) => `${v}h` },
    TEMP: { label: 'Temp.', value: (v) => `${v} °C` },
    Iws: { label: 'Viento acum.', value: (v) => `${v}` },
  },

  // ------------------------------------------------------------ laboratorio
  labels: {
    hour: ['Reloj', 'Hora del día'],
    temp: ['Termómetro', 'Temperatura'],
    iws: ['Acumulador eólico', 'Viento acumulado'],
    board: ['Corchera', 'Tendencias en directo'],
    tree: ['Holo-árbol', 'Cómo piensa el modelo'],
    paper: ['Periódico', 'Hallazgos del análisis'],
    alarm: ['Botón rojo', 'Simulador de crisis'],
  },
  labelValue: {
    hour: (h) => hourLabel(h),
    temp: (t) => `${fmt(t, 1)} °C`,
    iws: (w) => `Iws ${fmt(w, w < 10 ? 1 : 0)}`,
    tree: (found, total) => `${found}/${total} microclimas`,
    board: 'clic para ampliar',
    alarm: 'pulsar para empezar',
    paper: 'clic para leer',
  },
  panels: {
    hour: {
      desc: 'En los datos, la noche concentra más PM2.5 que la tarde: de madrugada el aire se queda pegado a la ciudad. El cielo del ventanal sigue a la hora; la bruma, a la estimación.',
      range: () => 'Rango válido: 0 a 23 h.',
    },
    temp: {
      desc: 'Sola apenas explica el PM2.5, pero el árbol la combina con el viento: los días fríos en calma suelen ser los más turbios.',
      range: (r) => `Registrado en 2010–14: ${fmt(r.min)} a ${fmt(r.max)} °C. La franja clara marca el 90 % central (${fmt(r.p5)} a ${fmt(r.p95)} °C).`,
    },
    iws: {
      desc: 'El depósito se llena mientras el viento sopla en la misma dirección y se vacía cuando cambia. Cuanto más lleno, más tiempo lleva el viento barriendo la ciudad.',
      range: (r) => `Escala logarítmica. Registrado: ${fmt(r.min, 2)} a ${fmt(r.max)}. Franja clara: 90 % central (${fmt(r.p5, 1)} a ${fmt(r.p95)}). Mediana: ${fmt(r.p50, 1)}.`,
    },
  },
  info: {
    window: {
      kicker: 'Vista a Pekín', title: 'El ventanal',
      desc: 'La bruma, el color del cielo, las partículas y la distancia a la que se ven las montañas siguen a la estimación del modelo. Cambia un parámetro y observa la ciudad.',
    },
    board: {
      kicker: 'Corchera', title: 'Tendencias en directo',
      desc: 'Cinco tarjetas comparan las medias reales de 2010–2014 (en gris) con lo que estima el modelo con tus valores (en color). Se redibujan con cada cambio.',
      action: 'Ampliar la corchera',
    },
    tree: {
      kicker: 'Holo-árbol', title: 'Cómo piensa el modelo',
      desc: (depth, leaves) => `El árbol hace hasta ${depth} preguntas sobre la hora, la temperatura y el viento. Tu escenario recorre el camino iluminado hasta uno de los ${leaves} microclimas.`,
      action: 'Ampliar el árbol',
    },
    alarm: {
      kicker: 'Simulador de emergencias', title: 'El botón rojo',
      desc: 'Lanza un episodio de contaminación extrema: sirenas, alerta en la ciudad y gente que enferma. Tendrás que mover la hora, la temperatura o el viento hasta estabilizar Pekín.',
      action: 'Iniciar la simulación',
    },
    paper: {
      kicker: 'Periódico', title: 'El Observador del Aire',
      desc: 'La portada resume los patrones que encontramos en los datos de 2010 a 2014: hora, estación, temperatura y viento.',
      action: 'Leer el periódico',
    },
  },
  presets: [
    'Noche de invierno en calma',
    'Tarde de verano con brisa',
    'Mañana tras un frente del noroeste',
    'Noche de otoño sin viento',
  ],
  missions: {
    touch: ['Primer ajuste', () => 'Cambia cualquier objeto brillante.'],
    wind: ['El barrendero invisible', () => 'Con la misma hora y temperatura, reduce la estimación a la mitad solo con el viento.'],
    blue: ['Cielo azul', (v) => `Consigue una estimación por debajo de ${fmt(v)} µg/m³.`],
    dark: ['Día gris', (v) => `Encuentra un escenario por encima de ${fmt(v)} µg/m³.`],
    leaves: ['Cazador de microclimas', (n, total) => `Descubre ${n} de los ${total} microclimas del árbol.`],
    read: ['Analista', () => 'Amplía la corchera y el holo-árbol.'],
    crisis: ['Gestor de crisis', () => 'Pulsa el botón rojo y estabiliza la ciudad.'],
  },
  stops: {
    window: 'Ventanal', iws: 'Acumulador', alarm: 'Botón rojo', board: 'Corchera',
    paper: 'Periódico', tree: 'Holo-árbol', hour: 'Reloj', temp: 'Termómetro',
  },
  progress: {
    reset: 'Borrar progreso',
    confirm: '¿Borrar misiones y microclimas? Pulsa otra vez',
    cleared: 'Progreso borrado: empiezas de cero',
  },
  hud: {
    delta: (d) => `${d > 0 ? '▲ +' : '▼ −'}${fmt(Math.abs(d))} µg/m³ ${d > 0 ? 'más turbio' : 'más limpio'}`,
    extrapolates: 'fuera de lo habitual: el modelo extrapola',
    usual: { temp: (r) => `habitual ${fmt(r.p5)} a ${fmt(r.p95)} °C`, iws: (r) => `habitual ${fmt(r.p5, 1)} a ${fmt(r.p95)}` },
    panelValue: { hour: (h) => hourLabel(h), temp: (t) => `${fmt(t, 1)} °C`, iws: (w) => `${fmt(w, w < 10 ? 1 : 0)} m/s acum.` },
    paramValue: { hour: (h) => hourLabel(h), temp: (t) => `${fmt(t, 1)} °C`, iws: (w) => fmt(w, w < 10 ? 1 : 0) },
    live: (pm, band, err) => `${fmt(pm)} µg/m³ · ${band} · ±${fmt(err)}`,
    // error típico del árbol en el microclima actual (o el global si hay pocos datos de prueba)
    maeLabel: (local) => (local ? 'aquí' : '(MAE)'),
    maeTitle: (e, global) => (e.local
      ? `En el periodo de prueba, cuando el árbol caía en este microclima (${fmt(e.n)} horas) se equivocaba de media ±${fmt(e.mae)} µg/m³. Error medio global: ±${fmt(global)}.`
      : `Este microclima apenas aparece en el periodo de prueba (${fmt(e.n)} horas): se muestra el error medio global (MAE).`),
  },
  toasts: {
    newLeaf: (n, total) => `Nuevo microclima descubierto (${n}/${total})`,
    mission: (title) => `Misión cumplida: ${title}`,
    guided: 'Usa las flechas ◀ ▶ para recorrer los objetos',
    touch: 'Joystick para caminar · arrastra para mirar · toca un objeto',
  },
  mode: {
    toFree: 'Pasar a modo libre', toFreeSub: 'Muévete en primera persona',
    toGuided: 'Pasar a modo guiado', toGuidedSub: 'Recorre los objetos con flechas',
  },
  prompt: {
    adjust: (what) => `Clic: ajustar ${what.toLowerCase()} · Rueda: ajuste rápido`,
    paper: 'Clic: leer el periódico',
    alarm: 'Clic: iniciar la simulación de crisis',
    zoom: 'Clic: ampliar',
  },
  zoom: {
    board: 'Las líneas de color son el modelo evaluado con tus valores actuales; las grises, las medias reales de 2010–2014. Se actualizan en directo.',
    tree: 'Cada pregunta del árbol divide los datos en dos. Tu escenario recorre el camino iluminado hasta un microclima: su valor es la media de las horas de entrenamiento que cayeron ahí.',
  },
  quality: {
    now: (tier, fps, scale, reloadNote) =>
      `Ahora: ${tier}${fps ? ` · ${fmt(fps)} FPS` : ''}${scale < 0.999 ? ` · resolución ${fmt(scale * 100)} %` : ''}.${reloadNote ? ' Los materiales simplificados cambian al recargar la página.' : ''}`,
    tiers: { high: 'Alta', medium: 'Media', low: 'Baja' },
  },

  // ------------------------------------------------------------ simulación de crisis
  crisis: {
    intro: (h, t, w, pm, leaves) =>
      `Noche de invierno sin viento: <b>${hourLabel(h)}</b> · <b>${fmt(t)} °C</b> · <b>Iws ${fmt(w, 1)}</b>.<br>El modelo estima <b>${fmt(pm)} µg/m³</b>, el peor de sus ${leaves} microclimas.`,
    goal: (target) => `Tu misión: bajar de ${fmt(target, 1)} µg/m³ moviendo una palanca cada vez.`,
    mute: 'Silenciar', unmute: 'Activar sonido',
    step: (n) => `Decisión ${n}`,
    chooseTitle: (n) => (n === 1 ? '¿Qué palanca mueves primero?' : '¿Qué palanca mueves ahora?'),
    chooseDesc: 'Elige una variable y ajústala. El modelo recalculará la estimación y verás el efecto en la ciudad.',
    hint: (name, pct) => `Pista: en el árbol, «${name.toLowerCase()}» explica el ${fmt(pct)} % de las decisiones. Prueba con cambios grandes.`,
    used: (n) => (n ? `usada ${n} ${n === 1 ? 'vez' : 'veces'}` : 'sin usar'),
    feedback: { great: '¡Gran mejora!', good: 'Mejora', awful: '¡Empeora mucho!', bad: 'Empeora', flat: 'Sin efecto' },
    people: {
      flat: 'El árbol funciona por escalones: este cambio no cruza ningún umbral del modelo.',
      less: (n) => `${fmt(n)} personas menos enferman cada hora`,
      more: (n) => `${fmt(n)} personas más enferman cada hora`,
      none: 'El aire ya está por debajo del umbral de afectados',
    },
    banner: {
      kickerOk: 'Situación controlada', kickerAlert: 'Alerta atmosférica',
      titleOk: 'Ciudad estabilizada', titleAlert: 'Episodio de contaminación extrema',
      grave: 'La situación sigue siendo grave', almost: 'Casi controlada: un empujón más',
      goal: (target) => `Objetivo: bajar de ${fmt(target, 1)} µg/m³`,
      rate: (r) => (r > 0 ? `+${fmt(r)} por hora` : 'sin nuevos casos'),
    },
    billboard: {
      ok: 'AIRE ESTABILIZADO', alert: 'ALERTA PM2.5 · PEKÍN',
      line: (ok, band, rate) => (ok ? `${band} · gracias por actuar` : `${band} · ${fmt(rate)} personas con síntomas por hora`),
    },
    summary: {
      best: (name, from, to, gain) => `Tu mejor decisión: ${name.toLowerCase()} de ${from} a ${to} (−${fmt(gain)} µg/m³).`,
      noBest: 'La ciudad vuelve a respirar.',
      kpi: {
        duration: ['Duración de la crisis', 'tiempo simulado'],
        decisions: (n) => [n === 1 ? 'Decisión' : 'Decisiones', n === 1 ? 'a la primera' : ''],
        pm: 'PM2.5 estimado (µg/m³)',
        cases: ['Personas con síntomas', 'durante la crisis*'],
        avoided: ['Casos evitados en 24 h', 'frente a no actuar*'],
      },
      table: ['#', 'Palanca', 'Cambio', 'PM2.5 (µg/m³)', 'Efecto', 'Personas/h'],
      note: (k, safe, mae) => `* Indicador ilustrativo: ${fmt(k)} personas con síntomas por hora por cada µg/m³ por encima de ${fmt(safe, 1)}. No es un modelo sanitario ni una alerta real. La estimación es del árbol de decisión (MAE ± ${fmt(mae)} µg/m³). 1 s de juego = 1 min simulado.`,
      effect: (d) => `${sign(d)}${fmt(Math.abs(d))}`,
      axis: '◀ más limpio · más turbio ▶',
    },
  },

  // ------------------------------------------------------------ pizarras (texturas canvas)
  boards: {
    hour: ['PM2.5 según la hora', (t, w) => `Gris: media real 2010–14 · Color: modelo con ${fmt(t)} °C e Iws ${fmt(w, 1)}`],
    wind: ['El viento limpia el aire', () => 'Barras: media real por tramo de Iws · Línea: modelo (escala logarítmica)'],
    temp: ['Y la temperatura…', (h, w) => `Barras: media real por tramo · Línea: modelo a las ${h} h con Iws ${fmt(w, 1)}`],
    heat: ['Mapa hora × viento', (t) => `Modelo con ${fmt(t)} °C · cada celda es una estimación`],
    trail: ['Tu rastro', () => 'Últimos escenarios'],
    trailRange: (lo, hi) => `mín ${fmt(lo)} · máx ${fmt(hi)}`,
    holoTitle: 'Cómo piensa el modelo',
    holoSub: (depth, leaves, mae) => `Árbol de decisión · ${depth} preguntas · ${leaves} microclimas · MAE ${fmt(mae, 1)} µg/m³`,
    holoRule: (rule) => `Microclima activo: ${rule}`,
    holoBasis: (n, err, found, total) => `Basado en ${fmt(n)} horas de entrenamiento con condiciones parecidas · ${err.local ? `error típico aquí ±${fmt(err.mae)}` : 'pocos datos de prueba'} · descubiertos ${found}/${total}`,
    ledAlert: '⚠ ALERTA · EPISODIO DE CONTAMINACIÓN',
    ledNormal: 'PM2.5 ESTIMADO · PEKÍN',
    whiteboard: {
      title: (depth) => `Árbol de decisión · profundidad ${depth}`,
      inputs: 'entradas: hora, TEMP, Iws  →  PM2.5',
      metrics: (mae, r2) => `MAE test ≈ ${fmt(mae)} µg/m³   ·   R² ${fmt(r2, 2)}`,
      leaves: (n) => `${n} hojas = ${n} microclimas`,
      root: (feature, t) => `¿${feature} ≤ ${fmt(t, 1)}?`,
      importance: 'importancia de cada variable',
    },
  },

  // ------------------------------------------------------------ periódico
  paper: {
    kicker: (rows) => `Análisis de ${fmt(rows)} horas de registros`,
    rows: (rows) => `${fmt(rows)} horas válidas`,
    leadTitle: 'El viento barre Pekín: sin él, el PM2.5 casi se triplica',
    leadDek: (calm, windy, ratio) => `Con el viento acumulado en calma (Iws < 5) la concentración media es de ${fmt(calm)} µg/m³; cuando supera 50, baja a ${fmt(windy)}. Es ${fmt(ratio, 1)} veces menos.`,
    leadBody: (iws, temp, hour) => `Iws suma la velocidad del viento hora a hora mientras sopla en la misma dirección. Cuanto más tiempo lleva soplando, más partículas se ha llevado. Es, con diferencia, la variable que más pesa en nuestro modelo: ${iws} % de la importancia, frente al ${temp} % de la temperatura y el ${hour} % de la hora.`,
    hourTitle: 'La ciudad respira peor de noche',
    hourBody: (ph, pv, lh, lv) => `El pico medio llega a la ${ph} h (${fmt(pv)} µg/m³) y el valle a las ${lh} h (${fmt(lv)}). Por la tarde la capa de aire es más alta y dispersa mejor; de noche se aplasta sobre la ciudad. El patrón se repite en las cuatro estaciones, con el invierno muy por encima.`,
    monthTitle: (a, b) => `${a} y ${b}, los meses más turbios`,
    monthBody: (best, bestV, worstV, worst) => `Los meses de calefacción y de estancamiento otoñal destacan. ${best} es el más limpio (${fmt(bestV)} µg/m³) frente a los ${fmt(worstV)} de ${worst}.`,
    dirTitle: 'Si el viento no decide, el aire se queda',
    tempTitle: 'La temperatura, sola, engaña',
    tempBody: (rho, range, mean) => `Su correlación con el PM2.5 es casi nula (ρ = ${fmt(rho, 2)}), pero el patrón no es plano: el máximo aparece entre ${range} °C (${fmt(mean)} µg/m³), con las inversiones térmicas de invierno, y el aire mejora por encima de 30 °C. Combinada con el viento, el árbol sí la aprovecha.`,
    recordDate: (day, month, year, hour, pct) => `${day} de ${month} de ${year}, ${hour} h. El ${fmt(pct, 1)} % de las horas superó 150 µg/m³.`,
    methodBody: (depth, leaves, from, to, gain) => `Árbol de decisión de ${depth} niveles (${leaves} hojas) con solo tres variables: hora, temperatura y viento acumulado. Entrenado con el 80 % más antiguo de los datos y evaluado en el 20 % final (${from} a ${to}). Mejora un ${fmt(gain, 1)} % a predecir siempre la media, pero el error sigue siendo alto: capta tendencias, no episodios extremos.`,
    mae: { tree: 'MAE del árbol', mean: 'Siempre la media', hour: 'Media por hora' },
    maeNote: (r2) => `µg/m³ de error absoluto medio en el periodo de prueba · R² = ${fmt(r2, 2)}`,
    months: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
    monthsLong: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    dirs: { cv: 'Calma / variable', SE: 'Sureste', NE: 'Noreste', NW: 'Noroeste' },
    seasons: { Invierno: 'Invierno', Primavera: 'Primavera', Verano: 'Verano', Otoño: 'Otoño' },
    date: (d) => `${d.day} de ${d.month} de ${d.year}`,
  },
};
