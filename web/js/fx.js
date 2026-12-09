// Silueta luminosa para destacar un objeto (modo guiado y objeto apuntado en modo libre).
// Pinta los objetos seleccionados en blanco en una máscara y dibuja un contorno de color
// alrededor de esa máscara. Solo trabaja cuando hay algo seleccionado; si no, se desactiva.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const LAYER = 7;

export class SilhouettePass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.selected = [];
    this.enabled = false;
    this.needsSwap = true;
    this.maskRT = new THREE.WebGLRenderTarget(1, 1);
    this.maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: THREE.DoubleSide });
    this.uniforms = {
      tDiffuse: { value: null }, tMask: { value: null },
      texel: { value: new THREE.Vector2(1, 1) }, color: { value: new THREE.Color('#ffffff') },
      strength: { value: 1 }, thick: { value: 3 },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse, tMask; uniform vec2 texel; uniform vec3 color; uniform float strength, thick;
        varying vec2 vUv;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          float c = texture2D(tMask, vUv).r;
          float m = 0.0;
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 0.5235988;
            vec2 d = vec2(cos(a), sin(a)) * texel * thick;
            m = max(m, texture2D(tMask, vUv + d).r);
            m = max(m, texture2D(tMask, vUv + d * 0.5).r);
          }
          float edge = clamp(m - c, 0.0, 1.0);
          gl_FragColor = vec4(base.rgb + color * (edge * 1.15 + c * 0.05) * strength, base.a);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this._clear = new THREE.Color();
  }

  /** objects: Object3D[] (se marcan con una capa propia); color: color del contorno. */
  select(objects, color) {
    for (const o of this.selected) o.traverse((c) => c.layers.disable(LAYER));
    this.selected = objects || [];
    for (const o of this.selected) o.traverse((c) => c.layers.enable(LAYER));
    if (color) this.uniforms.color.value.set(color);
    this.enabled = this.selected.length > 0;
  }

  /** scale: resolución de la máscara respecto a la imagen (0,5 en calidad media: 4 veces menos píxeles). */
  setSize(w, h) {
    const s = this.scale || 1, mw = Math.max(1, Math.round(w * s)), mh = Math.max(1, Math.round(h * s));
    this.maskRT.setSize(mw, mh);
    this.uniforms.texel.value.set(1 / mw, 1 / mh);
    this.uniforms.thick.value = Math.max(1.5, (Math.max(2.5, h / 300)) * s);
  }

  render(renderer, writeBuffer, readBuffer) {
    const sc = this.scene, cam = this.camera;
    const prevMask = cam.layers.mask, prevOverride = sc.overrideMaterial, prevBg = sc.background;
    renderer.getClearColor(this._clear);
    const prevAlpha = renderer.getClearAlpha();
    cam.layers.set(LAYER);
    sc.overrideMaterial = this.maskMat; sc.background = null;
    renderer.setRenderTarget(this.maskRT);
    renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(sc, cam);
    cam.layers.mask = prevMask; sc.overrideMaterial = prevOverride; sc.background = prevBg;
    renderer.setClearColor(this._clear, prevAlpha);

    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tMask.value = this.maskRT.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}
