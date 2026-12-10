import * as THREE from 'three';
import { paint, merge, xform, boxUV, lump, tube } from '../utils/GeometryUtils.js';
import { AssetManager } from '../core/AssetManager.js';
import { TAU } from '../utils/MathUtils.js';

/** Shared material set built from procedural textures (cloned per realm so disposal is isolated). */
export function makeMaterials(tex) {
  const stoneMap = (t, rx = 1, ry = 1) => { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; c.userData.shared = false; return c; };
  const M = {
    stone: new THREE.MeshStandardMaterial({ map: tex.ashlar, roughness: 0.92, color: 0xf2ece0 }),
    stoneDark: new THREE.MeshStandardMaterial({ map: tex.ashlar, roughness: 0.95, color: 0xb8b2a6 }),
    rock: new THREE.MeshStandardMaterial({ map: tex.rock, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: tex.plank, roughness: 0.85, color: 0xe6d2b8 }),
    woodDark: new THREE.MeshStandardMaterial({ map: tex.plank, roughness: 0.8, color: 0x9a7a5c }),
    bark: new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 0.95 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89a4a, metalness: 0.85, roughness: 0.32 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x353a3c, metalness: 0.7, roughness: 0.5 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.95, side: THREE.DoubleSide }),
    marble: new THREE.MeshStandardMaterial({ map: tex.marble, roughness: 0.28, metalness: 0.02 }),
    parquet: new THREE.MeshStandardMaterial({ map: tex.parquet, roughness: 0.5 }),
    leaf: new THREE.MeshStandardMaterial({ map: tex.leaf, vertexColors: true, roughness: 0.85 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xbcd4e6, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
    paper: new THREE.MeshStandardMaterial({ color: 0xf1e6c6, roughness: 0.9, side: THREE.DoubleSide }),
    glow: (c, i = 1.6) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.4 }),
  };
  return M;
}
/** Box with world-scale UVs so textures keep consistent texel density. */
export function box(w, h, d, mat, uvScale = 0.5) { const g = boxUV(new THREE.BoxGeometry(w, h, d), uvScale); return new THREE.Mesh(g, mat); }
export function cyl(rt, rb, h, seg, mat, uvScale = 0.5) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); return new THREE.Mesh(boxUV(g, uvScale), mat); }
export function put(mesh, x, y, z, ry = 0, shadow = true) { mesh.position.set(x, y, z); mesh.rotation.y = ry; mesh.castShadow = shadow; mesh.receiveShadow = true; return mesh; }

/** Arch ring: outer radius Ro, inner Ri, extruded `depth` along z. Sits on y=0, centred on x=0. */
export function archGeometry(Ri, Ro, depth, steps = 28) {
  const s = new THREE.Shape(); s.moveTo(-Ro, 0); s.absarc(0, 0, Ro, Math.PI, 0, true); s.lineTo(Ri, 0); s.absarc(0, 0, Ri, 0, Math.PI, false); s.lineTo(-Ro, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: steps }); g.translate(0, 0, -depth / 2); return boxUV(g, 0.45);
}
export function labelSprite(text, { sub = null, scale = 4, color = '#f6ecd0', font, h = 160, w = 768 } = {}) {
  const t = AssetManager.label(text, { sub, color, font, h, w }); const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: true });
  const s = new THREE.Sprite(m); s.scale.set(scale, scale * h / w, 1); s.userData.noOcclude = true; return s;
}
export function haloSprite(tex, color = 0xfff0b8, size = 1.2) {
  const m = new THREE.SpriteMaterial({ map: tex.dot, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }); const s = new THREE.Sprite(m); s.scale.set(size, size, 1); s.visible = false; s.userData.noOcclude = true; s.renderOrder = 6; return s;
}
/** Glowing swirl surface used for portals (colour + reveal driven by uniforms). */
export function portalSurface(width, height, color) {
  const shape = new THREE.Shape(); const w = width / 2, r = w; shape.moveTo(-w, 0); shape.lineTo(w, 0); shape.lineTo(w, height - r); shape.absarc(0, height - r, r, 0, Math.PI, false); shape.lineTo(-w, 0);
  const g = new THREE.ShapeGeometry(shape, 24);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uReveal: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vP; uniform float uTime,uReveal,uFlash; uniform vec3 uColor;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 c = vec2(vP.x, vP.y-${(height * 0.5).toFixed(2)}); float r = length(c), a = atan(c.y,c.x);
        float sw = n(vec2(a*1.6 + r*1.2 - uTime*0.35, r*1.5 - uTime*0.18)) * 0.6 + n(vec2(a*3.1 - r*2. + uTime*0.25, r*3. + uTime*0.1)) * 0.4;
        float edge = smoothstep(${(width * 0.5).toFixed(2)}, ${(width * 0.5 - 0.6).toFixed(2)}, max(abs(c.x), r*0.82));
        vec3 mist = vec3(0.62,0.66,0.7)*(0.28+0.4*sw); vec3 glow = uColor*(0.35+1.35*sw) + uColor*0.5*smoothstep(1.4,0.,r);
        vec3 col = mix(mist, glow, uReveal) + vec3(1.,.95,.8)*uFlash; float al = mix(0.35, 0.82, uReveal) * (0.5+0.5*sw) + 0.15*edge; gl_FragColor = vec4(col, clamp(al*(0.55+0.45*edge) + uFlash*0.5, 0., 1.)); }` });
  const m = new THREE.Mesh(g, mat); m.userData.noOcclude = true; m.renderOrder = 3; return m;
}
export function starfieldPoints(tex, count = 120, radius = 1, color = 0xcfe0ff) {
  const pos = new Float32Array(count * 3); for (let i = 0; i < count; i++) { const a = Math.random() * TAU, b = Math.acos(2 * Math.random() - 1), r = radius * (0.6 + Math.random() * 0.4); pos.set([r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a)], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ map: tex.dot, color, size: 0.06, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
}
export { THREE };
