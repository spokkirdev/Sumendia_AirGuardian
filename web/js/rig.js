// Cámara en primera persona: orientación suavizada, viajes animados (tweens), caminar con
// aceleración y frenada, balanceo de cabeza, FOV al correr y colisiones con la sala.
// No escucha eventos: input.js le pasa la mirada y los ejes de movimiento, y app.js llama a update().
import * as THREE from 'three';
import { EYE, collide, aim } from './collision.js';

export { EYE };
const WALK = 3.1; // m/s (al correr, 5,4: lo pone input.js en ax.speed)

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ room: object, obstacles: () => object[], baseFov: () => number, reduceMotion: boolean }} opts
 */
export function createRig(camera, { room, obstacles, baseFov, reduceMotion }) {
  // yaw/pitch = orientación mostrada; tYaw/tPitch = orientación pedida (se suaviza hacia ella)
  let yaw = 0, pitch = -0.06, tYaw = yaw, tPitch = pitch;
  let tween = null, bobPhase = 0, bobAmp = 0;
  const vel = new THREE.Vector3(), wish = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  camera.rotation.order = 'YXZ';
  camera.position.set(0, EYE, 4.4);

  const rig = {
    get yaw() { return yaw; },
    get busy() { return !!tween; },
    /** Detiene un viaje en curso y deja la mirada donde está. */
    cancelTween() { tween = null; tYaw = yaw; tPitch = pitch; },
    /** Sin inercia (al cambiar de modo o empezar la crisis). */
    stop() { vel.set(0, 0, 0); },
    /** Mirar: dx/dy en píxeles, k = sensibilidad (rad/px). */
    look(dx, dy, k) {
      if (tween) rig.cancelTween();
      tYaw -= dx * k;
      tPitch = Math.min(1.35, Math.max(-1.35, tPitch - dy * k));
    },
    /** Viaja a `to` mirando con (ty, tp); instantáneo con movimiento reducido. */
    startTween(to, ty, tp, instant = false) {
      let dy = ty - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (instant || reduceMotion) {
        camera.position.copy(to); yaw = tYaw = yaw + dy; pitch = tPitch = tp; tween = null; return;
      }
      const dist = camera.position.distanceTo(to);
      const dur = Math.min(1.7, Math.max(0.8, 0.65 + dist * 0.09 + Math.abs(dy) * 0.12));
      tween = { from: camera.position.clone(), to, y0: yaw, y1: yaw + dy, p0: pitch, p1: tp, t: 0, dur };
    },
    /** Cámara a pos mirando a at (sin animación). */
    viewAt(pos, at) {
      tween = null;
      const a = aim(pos, at);
      rig.startTween(new THREE.Vector3(...pos), a.yaw, a.pitch, true);
    },
    /**
     * Un fotograma. free = se puede caminar; ax = ejes de input.axes() ({ x, z, speed, run }).
     */
    update(dt, free, ax) {
      wish.set(0, 0, 0);
      if (ax.x || ax.z) {
        fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        wish.addScaledVector(fwd, ax.z).addScaledVector(right, ax.x);
      }
      const moving = wish.lengthSq() > 1e-6;
      if (moving) { wish.normalize().multiplyScalar(ax.speed); if (tween) rig.cancelTween(); }

      if (tween) {
        tween.t = Math.min(1, tween.t + dt / tween.dur);
        const t = tween.t, k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
        camera.position.lerpVectors(tween.from, tween.to, k);
        yaw = tYaw = tween.y0 + (tween.y1 - tween.y0) * k;
        pitch = tPitch = tween.p0 + (tween.p1 - tween.p0) * k;
        if (tween.t >= 1) tween = null;
        return;
      }
      const kl = 1 - Math.exp(-dt * 30); // suavizado muy corto: quita tirones sin notar retraso
      yaw += (tYaw - yaw) * kl; pitch += (tPitch - pitch) * kl;
      if (!free) return;
      vel.lerp(wish, 1 - Math.exp(-dt * (moving ? 9 : 11)));
      if (vel.lengthSq() > 1e-5) { camera.position.addScaledVector(vel, dt); collide(camera.position, obstacles(), room); }
      else vel.set(0, 0, 0);
      const sp = vel.length();
      bobPhase += dt * sp * 4.3;
      bobAmp += ((sp > 0.25 ? Math.min(1, sp / WALK) : 0) - bobAmp) * (1 - Math.exp(-dt * 8));
      const ty = EYE + Math.sin(bobPhase) * 0.024 * bobAmp;
      camera.position.y += (ty - camera.position.y) * (1 - Math.exp(-dt * 12));
      const fovT = baseFov() + (ax.run && sp > 3.6 ? 5 : 0);
      if (Math.abs(camera.fov - fovT) > 0.01) { camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 6)); camera.updateProjectionMatrix(); }
    },
    /** Aplica la orientación (más el temblor de la crisis). */
    applyRotation(shake) { camera.rotation.set(pitch + shake.x, yaw + shake.y, shake.z); },
  };
  return rig;
}

