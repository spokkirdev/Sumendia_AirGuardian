// Geometría del jugador en la sala, sin dependencias (se prueba con Node).

export const EYE = 1.65;        // altura de los ojos (m)
export const PLAYER_R = 0.35;   // radio del jugador (m)

/**
 * Empuja el punto p ({x, z}) fuera de las paredes y de los obstáculos (círculos {x, z, r} y
 * rectángulos {x0, x1, z0, z1}), deslizando a lo largo de ellos. Función pura: se prueba con Node.
 */
export function collide(p, obstacles, room, r = PLAYER_R) {
  p.x = Math.min(room.x1 - 0.5, Math.max(room.x0 + 0.5, p.x));
  p.z = Math.min(room.z1 - 0.5, Math.max(room.z0 + 0.7, p.z));
  for (const o of obstacles) {
    if (o.r !== undefined) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 1e-6) { p.x = o.x + (dx / d) * m; p.z = o.z + (dz / d) * m; }
      continue;
    }
    const cx = Math.min(o.x1, Math.max(o.x0, p.x)), cz = Math.min(o.z1, Math.max(o.z0, p.z));
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-6) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; }
    else { // dentro del mueble: sale por el lado más cercano
      const l = p.x - o.x0, rr = o.x1 - p.x, f = p.z - o.z0, b = o.z1 - p.z, mn = Math.min(l, rr, f, b);
      if (mn === l) p.x = o.x0 - r; else if (mn === rr) p.x = o.x1 + r; else if (mn === f) p.z = o.z0 - r; else p.z = o.z1 + r;
    }
  }
  return p;
}

/** Orientación (yaw, pitch) para mirar desde pos hacia at. */
export function aim(pos, at) {
  const dx = at[0] - pos[0], dy = at[1] - pos[1], dz = at[2] - pos[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}
