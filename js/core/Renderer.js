import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const QUALITY = {
  low:    { pixelRatio: 0.75, shadows: false, shadowSize: 1024, composer: false, bloom: false, grass: 0.22, trees: 0.6, flowers: 0.3, particles: 0.4, lumpDetail: 1, terrainSeg: 200, terrainShadows: false },
  medium: { pixelRatio: 1,    shadows: true,  shadowSize: 2048, composer: true,  bloom: false, grass: 0.55, trees: 0.85, flowers: 0.6, particles: 0.7, lumpDetail: 1, terrainSeg: 260, terrainShadows: false },
  high:   { pixelRatio: 1.5,  shadows: true,  shadowSize: 2048, composer: true,  bloom: true,  grass: 1.0, trees: 1.0, flowers: 1.0, particles: 1.0, lumpDetail: 2, terrainSeg: 320, terrainShadows: true },
  ultra:  { pixelRatio: 2,    shadows: true,  shadowSize: 4096, composer: true,  bloom: true,  grass: 1.7, trees: 1.2, flowers: 1.4, particles: 1.3, lumpDetail: 2, terrainSeg: 360, terrainShadows: true },
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uLift: { value: new THREE.Color(0.97, 1.0, 1.06) }, uGain: { value: new THREE.Color(1.06, 1.02, 0.94) }, uVig: { value: 0.28 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat,uContrast,uVig,uTime; uniform vec3 uLift,uGain; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
      vec3 col = c.rgb * mix(uLift, uGain, smoothstep(0.0, 1.2, l)); col = mix(vec3(l), col, uSat);
      col = (col - 0.18)*uContrast + 0.18; vec2 d = vUv-0.5; float v = 1.0 - uVig*smoothstep(0.25, 0.85, dot(d,d)*2.0);
      gl_FragColor = vec4(max(col*v, 0.0), c.a); }`,
};

/** WebGL renderer + optional post chain (MSAA scene → bloom → colour grade → tone-map/sRGB). */
export class Renderer {
  constructor(container, settings) {
    this.container = container; this.settings = settings; this.quality = QUALITY[settings.get('quality')] ?? QUALITY.medium; this.qualityName = settings.get('quality');
    try { this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false }); }
    catch (e) { throw new Error('WebGL could not be initialised. Please use a recent desktop browser with hardware acceleration enabled. (' + e.message + ')'); }
    const r = this.gl; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = true;
    r.domElement.id = 'game-canvas'; container.appendChild(r.domElement); this.canvas = r.domElement; this.composer = null; this.grade = null; this.bloom = null;
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), 16 / 9, 0.06, 3000); this._ctxLost = false;
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this._ctxLost = true; this.onContextLost?.(); }); this.canvas.addEventListener('webglcontextrestored', () => { this._ctxLost = false; this.onContextRestored?.(); });
    this.setQuality(this.qualityName); this.resize();
  }
  get capabilities() { return this.gl.capabilities; }
  setQuality(name) {
    this.qualityName = name; this.quality = QUALITY[name] ?? QUALITY.medium; const q = this.quality;
    this.gl.shadowMap.enabled = q.shadows; this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio)); this._buildComposer(); this.resize(); this.onQuality?.(q, name);
  }
  _buildComposer() {
    this.composer?.dispose?.(); this.composer = null; if (!this.quality.composer) return;
    const size = this.gl.getDrawingBufferSize(new THREE.Vector2()); const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.gl, rt); this.renderPass = new RenderPass(new THREE.Scene(), this.camera); this.composer.addPass(this.renderPass);
    if (this.quality.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.65, 0.9); this.composer.addPass(this.bloom); } else this.bloom = null;
    this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade); this.composer.addPass(new OutputPass());
  }
  setLook({ exposure = 1, sat = 1.08, contrast = 1.06, lift = [0.97, 1, 1.06], gain = [1.06, 1.02, 0.94], vignette = 0.28, bloom = 0.22 } = {}) {
    this.gl.toneMappingExposure = exposure; if (this.grade) { const u = this.grade.uniforms; u.uSat.value = sat; u.uContrast.value = contrast; u.uLift.value.set(...lift); u.uGain.value.set(...gain); u.uVig.value = vignette; } if (this.bloom) this.bloom.strength = bloom;
  }
  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight; this.gl.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.composer?.setSize(w, h); this.width = w; this.height = h;
  }
  render(scene, camera = this.camera) {
    if (this._ctxLost) return; if (this.composer) { this.renderPass.scene = scene; this.renderPass.camera = camera; this.composer.render(); } else this.gl.render(scene, camera);
  }
  dispose() { this.composer?.dispose?.(); this.gl.dispose(); this.canvas.remove(); }
}
