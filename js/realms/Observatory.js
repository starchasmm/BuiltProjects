import * as THREE from 'three';
import { Realm, tick } from './Realm.js';
import { TerrainField, Polyline } from '../environment/Terrain.js';
import { fbm2, smoothstep, TAU, Rng, ridged2 } from '../utils/MathUtils.js';
import { merge, xform, tube, lump, paint } from '../utils/GeometryUtils.js';
import { plantTrees, plantRocks, scatter } from '../environment/Vegetation.js';
import { box, cyl, put } from '../environment/EnvironmentAssets.js';
import { AssetManager } from '../core/AssetManager.js';
import { ParticleField, GLSL_NOISE } from '../environment/Atmosphere.js';
import { SHAPES } from '../content/constellations.js';
import { LOCKED, PROMPTS } from '../content/dialogue.js';
import { CONSTELLATIONS } from '../content/original.js';

const L = -0.9;
const SPUR = new Polyline([[14, -14], [21, -21], [28, -28]], { smooth: false });
const OBS = { x: 0, z: -8, r: 9, h: 7 };
const SPOT = { 'constellation-orion': [13, 1.5], 'constellation-ursa': [-9.5, -26.5], 'constellation-lyra': [-14.5, 3], 'constellation-cassiopeia': [16, -17], 'constellation-cygnus': [-9, 6.4], 'constellation-sagittarius': [3.4, -5.6] };

/** Observatory of Oddities — a moonlit mountaintop terrace, a slit-domed observatory, and a sea of clouds below. */
export class Observatory extends Realm {
  constructor(game) { super(game, 'observatory'); this.walkRadius = 42; this.walkHalf = 60; this.surface = 'stone'; this.spinners = []; }
  get spawn() { return { x: 0, z: 22, yaw: 0 }; }
  surfaceAt(x, z) { return this.field.pathMask(x, z) > 0.4 && Math.hypot(x, z) > 24 ? 'dirt' : 'stone'; }
  async build(progress) {
    const G = this.game, rng = this.rng; progress(0.05, 'Waiting for the moon…'); const moon = [0.18, 0.62, 0.76];
    this.setupSky({ top: 0x02040c, mid: 0x0b1430, horizon: 0x24305a, ground: 0x0a0e1a, sunDir: moon, sunColor: 0x9db8ff, sunSize: 0.0, cloud: 0.12, cloudColor: 0x7084b8, cloudShade: 0x1a2240, cloudSpeed: 0.0015, stars: 1.6, moonDir: moon, moon: 1.0, haze: 0.2 },
      { sunDir: moon, sunColor: 0xa6c0ff, sunIntensity: 1.9, skyColor: 0x3a4c88, groundColor: 0x161c2c, hemiIntensity: 0.55, fillColor: 0x4a5c9a, fillIntensity: 0.22, fog: 0x0d1630, fogDensity: 0.0038, envIntensity: 0.55, shadowRange: 46, ambient: 0.05 });
    G.renderer.setLook({ exposure: 1.25, sat: 1.05, contrast: 1.1, lift: [0.96, 1.0, 1.1], gain: [1.0, 1.02, 1.1], vignette: 0.34, bloom: 0.55 });
    const base = (x, z) => { const r = Math.hypot(x, z), spur = 1 - smoothstep(3.2, 8.5, SPUR.distance(x, z)); const drop = smoothstep(31, 47, r) * (46 + 14 * ridged2(x * 0.03, z * 0.03, 3)) * (1 - spur * 0.97); return 0.3 * fbm2(x * 0.05, z * 0.05, 3) - drop + (r > 31 ? 0.5 * fbm2(x * 0.15, z * 0.15, 2) * smoothstep(31, 40, r) : 0); };
    const field = new TerrainField({ seed: 9, size: 400, base, flats: [{ x: 0, z: 0, r: 29, h: 0, blend: 6 }, { x: 28, z: -28, r: 4.5, h: -0.2, blend: 5 }, { x: -9, z: 10, r: 8, h: L + 0.55, blend: 6 }, { x: 0, z: 27, r: 5, h: 0, blend: 4 }], paths: [[[14, -14], [21, -21], [27, -27]]], pathWidth: 2.4,
      waterLevel: L, waterDepth: 1.1, waterDepthRamp: 1.6, bank: 3, waters: [{ x: -9, z: 10.5, r: 3.6, sx: 1.2 }], bowl: { r0: 200, r1: 260, h: 0 }, groundFloor: -200 });
    field._floor = null; const place = []; for (const p of scatter({ rng, count: 22, r: 40, minDist: 7, accept: (x, z) => { const r = Math.hypot(x, z); return r > 28 && r < 36 && field.slope(x, z) < 0.3 && SPUR.distance(x, z) > 5 ? 1 : 0; } })) place.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), type: rng.chance(0.6) ? 'bare' : 'pine', scale: rng.range(0.9, 1.4) });
    await tick(); progress(0.2, 'Carving the summit…');
    this.setupTerrain(field, { palette: { grassA: 0x2f4a3a, grassB: 0x3c5a48, dry: 0x4a5a50, deep: 0x1c3a30, dirt: 0x55585e, rock: 0x7a8294, wet: 0x1c2a32 }, aoSpots: [], backdrop: { colors: [0x2a3558, 0x222c4e, 0x1a2444], height: 190, radius: 540, snow: true, fogColor: 0x0d1630 } });
    const forest = plantTrees({ parent: this.root, textures: this.tex, quality: this.q, placements: place, seed: 5, variants: 2 }); G.collision.addCircles(forest.colliders);
    const rocks = []; for (const p of scatter({ rng, count: 40, r: 38, minDist: 4, accept: (x, z) => { const r = Math.hypot(x, z); return r > 26 && r < 38 && field.slope(x, z) < 0.4 ? 1 : 0; } })) rocks.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), scale: rng.range(0.6, 2.0) });
    const rk = plantRocks({ parent: this.root, textures: this.tex, rng, placements: rocks, mossy: false, tintColor: 0x9aa4c0 }); G.collision.addCircles(rk.colliders);
    this.setupWater({ shallow: 0x1a3a5a, deep: 0x050a18, extent: 20, center: [-9, 10], strength: 0.4, sunColor: 0xcfe0ff });
    this.buildTerrace(); this.buildObservatory(); this.buildCloudSea(); await tick(); progress(0.55, 'Setting out the instruments…');
    this.buildConstellations(); this.buildFallenStar(); this.buildBraziers(); this.buildShootingStars();
    this.addGateway({ x: 0, z: 27.5, yaw: Math.PI, color: 0x83b8d9 });
    this.addParticles({ count: 140, box: [60, 12, 60], size: 0.07, color: 0xaecbff, color2: 0xe8f0ff, drift: [1.2, 0.6, 1.2], speed: 0.14, flicker: 0.6, opacity: 0.55, minY: 0.5, seed: 14 });
    this.updaters.push((dt, t) => { for (const s of this.spinners) s.update(dt, t); });
    progress(1, 'Ready');
  }
  buildTerrace() {
    const M = this.M; const tex = AssetManager.canvasTexture(1024, (c, w) => { c.fillStyle = '#bfc0c4'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2); c.strokeStyle = '#3a4258'; for (const [r, lw] of [[500, 6], [470, 2], [380, 3], [300, 2], [160, 4]]) { c.lineWidth = lw; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); } c.lineWidth = 2; for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, r0 = i % 6 === 0 ? 440 : 470; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * 500, Math.sin(a) * 500); c.stroke(); }
      c.fillStyle = '#7a8aa8'; Object.values(SHAPES).forEach((s, k) => { const a = k / 6 * TAU, cx = Math.cos(a) * 340, cy = Math.sin(a) * 340; c.strokeStyle = '#4a5a78'; c.lineWidth = 3; for (const [p, q] of s.lines) { c.beginPath(); c.moveTo(cx + s.stars[p][0] * 60, cy - s.stars[p][1] * 60); c.lineTo(cx + s.stars[q][0] * 60, cy - s.stars[q][1] * 60); c.stroke(); } for (const [x, y, m] of s.stars) { c.beginPath(); c.arc(cx + x * 60, cy - y * 60, 3 + m * 4, 0, TAU); c.fill(); } }); }); this.disposer.add(tex);
    const g = new THREE.CircleGeometry(23, 64); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 46 + 0.5, -p.getZ(i) / 46 + 0.5);
    const d = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.05, color: 0x6c7690 })); d.position.y = 0.06; d.receiveShadow = true; d.userData.noOcclude = true; this.add(d);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(23, 0.2, 6, 64), M.stoneDark); rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; this.add(rim);
    // balustrade around the terrace edge (decorative + colliding), open toward the south gateway and the east spur
    const n = 44; for (let i = 0; i < n; i++) { const a = i / n * TAU, x = Math.sin(a) * 26.5, z = Math.cos(a) * 26.5; if (Math.hypot(x - 0, z - 27) < 4.5 || Math.hypot(x - 17, z + 17) < 6) continue; const seg = box(3.6, 1.0, 0.4, M.stone, 0.3); put(seg, x, 0.5, z, a); this.add(seg); this.game.collision.addBox({ cx: x, cz: z, hx: 1.85, hz: 0.25, rot: a }); }
    // celestial globe on a stand
    const gl = new THREE.Group(); gl.position.set(14, 0, -5); this.add(gl); gl.add(put(cyl(0.3, 0.45, 1.0, 10, M.stoneDark), 0, 0.5, 0)); const sph = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16), new THREE.MeshStandardMaterial({ color: 0x1c2a56, metalness: 0.5, roughness: 0.4, emissive: 0x0a1230, emissiveIntensity: 0.6 })); sph.position.y = 1.8; gl.add(sph); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.025, 6, 40), M.brass); ring.position.y = 1.8; ring.rotation.z = 0.4; gl.add(ring); this.spinners.push({ update: dt => (sph.rotation.y += dt * 0.15) }); this.game.collision.addCircle({ x: 14, z: -5, r: 0.55 });
  }
  buildObservatory() {
    const M = this.M, { x, z, r, h } = OBS, gap = 0.3; const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40, 1, true, gap, TAU - gap * 2), new THREE.MeshStandardMaterial({ map: this.tex.ashlar, roughness: 0.9, side: THREE.DoubleSide, color: 0xc8ccd8 })); wall.position.set(x, h / 2, z); wall.castShadow = true; this.add(wall); this.occluders.add(wall.clone());
    const n = 20; for (let i = 0; i < n; i++) { const a = gap + (i + 0.5) / n * (TAU - gap * 2); this.game.collision.addBox({ cx: x + Math.sin(a) * (r + 0.1), cz: z + Math.cos(a) * (r + 0.1), hx: (TAU - gap * 2) * r / n / 2 + 0.1, hz: 0.5, rot: a, id: 'obs-wall' }); }
    const slit = 0.22; const dome = new THREE.Mesh(new THREE.SphereGeometry(r + 0.3, 48, 24, Math.PI / 2 + slit, TAU - slit * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8c96b0, metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide })); dome.position.set(x, h, z); dome.castShadow = true; dome.material.shadowSide = THREE.DoubleSide; this.add(dome);
    for (let i = 0; i < 7; i++) { const rb = new THREE.Mesh(new THREE.TorusGeometry(r + 0.32, 0.05, 6, 40, Math.PI), M.brass); rb.rotation.y = i / 7 * Math.PI; rb.position.set(x, h, z); rb.rotation.z = 0; rb.visible = false; this.add(rb); }
    const rimR = new THREE.Mesh(new THREE.TorusGeometry(r + 0.1, 0.18, 8, 48), M.brass); rimR.rotation.x = Math.PI / 2; rimR.position.set(x, h, z); this.add(rimR);
    const fl = cyl(r - 0.1, r - 0.1, 0.16, 40, new THREE.MeshStandardMaterial({ map: this.tex.marble, roughness: 0.3, color: 0x6a7490 }), 0.08); put(fl, x, 0.14, z, 0, false); this.add(fl);
    // telescope on a pedestal, tilted through the slit toward the moon
    const tg = new THREE.Group(); tg.position.set(x, 0, z - 0.5); this.add(tg); tg.add(put(cyl(0.35, 0.6, 1.1, 12, M.stoneDark), 0, 0.65, 0)); const yoke = box(0.9, 0.1, 0.2, M.brass); yoke.position.y = 1.25; tg.add(yoke);
    const tube2 = new THREE.Group(); tube2.position.set(0, 1.5, 0); tube2.rotation.x = -(Math.PI / 2 - 0.78); tg.add(tube2); const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 3.4, 20), new THREE.MeshStandardMaterial({ color: 0xd8dce8, metalness: 0.7, roughness: 0.25 })); body.position.y = 1.2; body.castShadow = true; tube2.add(body); const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 20), M.brass); band.position.y = 2.4; tube2.add(band); const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 12), M.brass); eye.position.y = -0.7; tube2.add(eye);
    this.game.collision.addCircle({ x, z: z - 0.5, r: 0.7, kind: 'telescope' }); this.telescopeAnchor = new THREE.Vector3(x, 1.7, z - 0.5 + 0.9);
    this.addInteractable({ id: 'telescope', kind: 'telescope', label: 'The telescope', anchor: this.telescopeAnchor, range: 3.4, prompt: PROMPTS.telescope, onInteract: () => this.game.telescope?.open(), done: () => this.save.has('optional-telescope') });
    const lamp = new THREE.PointLight(0x9fc0ff, 6, 14, 1.8); lamp.position.set(x + 2, 4, z + 2); this.add(lamp);
    for (const a of [-2.2, 2.2]) { const lt = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M.glow(0xffd890, 2)); lt.position.set(x + Math.sin(a) * 7.6, 3.4, z + Math.cos(a) * 7.6 * -1); this.add(lt); }
  }
  buildCloudSea() {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(0x6a82c0) } }, fog: false,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `${GLSL_NOISE} varying vec3 vW; uniform float uTime; uniform vec3 uC; void main(){ vec2 p = vW.xz*0.012 + vec2(uTime*0.004, uTime*0.0025); float n = fbm(p) * 0.7 + fbm(p*2.7 + 4.)*0.3; float a = smoothstep(0.38, 0.72, n); float d = length(vW.xz - cameraPosition.xz); a *= smoothstep(700., 120., d); a *= smoothstep(30., 52., length(vW.xz)); vec3 col = mix(uC*0.35, uC, n); gl_FragColor = vec4(col, a*0.92);
        #include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), mat); m.position.y = -20; m.renderOrder = 1; m.frustumCulled = false; m.userData.noOcclude = true; this.add(m); this.updaters.push((dt, t, p) => { mat.uniforms.uTime.value = t; m.position.x = p.x; m.position.z = p.z; });
  }
  glowStars(shape, scale, color = 0xcfe0ff) {
    const g = new THREE.Group(), M = this.M, mats = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.4, roughness: 0.3 }); const pts = shape.stars.map(([x, y, m]) => new THREE.Vector3(x * scale, y * scale, 0));
    shape.stars.forEach(([x, y, m], i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.035 + m * 0.045, 10, 8), shape.pair?.includes(i) ? M.glow(0xffd890, 3) : mats); s.position.copy(pts[i]); g.add(s); });
    for (const [a, b] of shape.lines) { const d = pts[a].distanceTo(pts[b]), l = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, d, 4), new THREE.MeshBasicMaterial({ color: 0x9fb8e8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })); l.position.copy(pts[a]).add(pts[b]).multiplyScalar(0.5); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pts[b].clone().sub(pts[a]).normalize()); g.add(l); } return g;
  }
  buildConstellations() {
    const M = this.M, save = this.save, order = CONSTELLATIONS.map(c => c.id); const add = (id, anchorPos, opts = {}) => this.addDiscovery(id, { pos: anchorPos, range: opts.range ?? 3.2, halo: 0xbcd4ff, haloSize: 1.1, requires: id === 'constellation-sagittarius' ? () => (order.filter(o => o !== id).every(o => save.has(o)) ? { ok: true } : { ok: false, reason: LOCKED.sagittarius }) : undefined });
    const gy = ([x, z]) => this.heightAt(x, z);
    // Orion — a star chart on a candlelit table
    { const [x, z] = SPOT['constellation-orion']; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -0.5; this.add(g); g.add(put(box(2.0, 0.08, 1.2, M.wood), 0, 0.9, 0)); for (const [a, b] of [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]]) g.add(put(box(0.08, 0.88, 0.08, M.woodDark), a, 0.44, b));
      const chart = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), new THREE.MeshStandardMaterial({ map: this.chartTexture('constellation-orion'), roughness: 0.9 })); chart.rotation.x = -Math.PI / 2; chart.position.y = 0.95; g.add(chart); const can = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), M.cloth); can.position.set(0.8, 1.05, 0.3); g.add(can); const fl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.glow(0xffc870, 3)); fl.position.set(0.8, 1.2, 0.3); g.add(fl);
      const pl = new THREE.PointLight(0xffc27a, 2.5, 6, 2); pl.position.set(0.8, 1.35, 0.3); g.add(pl); this.game.collision.addBox({ cx: x, cz: z, hx: 1.05, hz: 0.65, rot: -0.5 }); add('constellation-orion', new THREE.Vector3(x, 1.2, z)); }
    // Ursa Major — an engraved dial on a lookout plinth
    { const [x, z] = SPOT['constellation-ursa']; const g = new THREE.Group(); g.position.set(x, 0, z); this.add(g); g.add(put(cyl(0.7, 0.9, 1.0, 10, M.stone, 0.4), 0, 0.5, 0)); const top = cyl(0.85, 0.85, 0.1, 24, M.brass); top.position.y = 1.05; g.add(top); const gs = this.glowStars(SHAPES['constellation-ursa'], 0.55); gs.rotation.x = -Math.PI / 2; gs.position.y = 1.16; g.add(gs); this.game.collision.addCircle({ x, z, r: 0.95 }); add('constellation-ursa', new THREE.Vector3(x, 1.4, z)); }
    // Lyra — a brass lyre on a pedestal
    { const [x, z] = SPOT['constellation-lyra']; const g = new THREE.Group(); g.position.set(x, 0, z); this.add(g); g.add(put(cyl(0.35, 0.5, 1.1, 10, M.stoneDark, 0.4), 0, 0.55, 0)); const ly = new THREE.Group(); ly.position.y = 1.7; ly.rotation.y = 0.8; g.add(ly);
      for (const s of [-1, 1]) { const arm = new THREE.Mesh(tube([[s * 0.36, 0.0, 0], [s * 0.42, 0.35, 0], [s * 0.3, 0.7, 0]], 0.028, 0.02, 6, 8), M.brass); ly.add(arm); } const bar = box(0.7, 0.05, 0.05, M.brass); bar.position.y = 0.72; ly.add(bar); const base = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), M.brass); base.scale.set(1.5, 0.55, 0.6); base.position.y = -0.04; ly.add(base);
      for (let i = 0; i < 7; i++) { const sx = -0.28 + i * 0.093, st = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.7, 4), M.glow(0xcfe0ff, 2)); st.position.set(sx, 0.36, 0); ly.add(st); } this.spinners.push({ update: (dt, t) => (ly.rotation.y = 0.8 + Math.sin(t * 0.3) * 0.15) }); this.game.collision.addCircle({ x, z, r: 0.55 }); add('constellation-lyra', new THREE.Vector3(x, 2.0, z)); }
    // Cassiopeia — a stone throne beneath a floating W of stars
    { const [x, z] = SPOT['constellation-cassiopeia']; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(-x, -z) + Math.PI; this.add(g); g.add(put(box(1.5, 0.5, 1.3, M.stoneDark, 0.4), 0, 0.25, 0)); g.add(put(box(1.5, 1.8, 0.35, M.stone, 0.4), 0, 1.3, -0.5)); for (const s of [-1, 1]) g.add(put(box(0.25, 0.9, 1.3, M.stone, 0.4), s * 0.8, 0.65, 0)); const gs = this.glowStars(SHAPES['constellation-cassiopeia'], 0.7); gs.position.set(0, 3.0, -0.5); g.add(gs); this.spinners.push({ update: (dt, t) => (gs.position.y = 3.0 + Math.sin(t * 0.8) * 0.06) });
      this.game.collision.addBox({ cx: x, cz: z, hx: 0.9, hz: 0.7, rot: g.rotation.y }); add('constellation-cassiopeia', new THREE.Vector3(x, 1.0, z).add(new THREE.Vector3(Math.sin(g.rotation.y) * 0.1, 0, Math.cos(g.rotation.y) * 0.1))); }
    // Cygnus — a stone swan by the reflecting pool
    { const [x, z] = SPOT['constellation-cygnus']; const g = new THREE.Group(); g.position.set(x, 0, z); this.add(g); const white = new THREE.MeshStandardMaterial({ color: 0xe0e6f4, roughness: 0.35, metalness: 0.05 }); g.add(put(cyl(0.8, 1.0, 0.5, 14, M.stoneDark, 0.4), 0, 0.25, 0));
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), white); body.scale.set(1.5, 0.7, 0.8); body.position.y = 0.95; g.add(body); const neck = new THREE.Mesh(tube([[0.55, 1.0, 0], [0.85, 1.4, 0], [0.8, 1.85, 0], [0.9, 2.1, 0]], 0.09, 0.06, 8, 12), white); g.add(neck); const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), white); head.position.set(0.92, 2.12, 0); g.add(head); const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0xd69a4a })); beak.rotation.z = -Math.PI / 2; beak.position.set(1.08, 2.1, 0); g.add(beak);
      for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), white); w.scale.set(1.2, 0.18, 0.7); w.position.set(-0.15, 1.2, s * 0.5); w.rotation.x = s * 0.5; g.add(w); } const gs = this.glowStars(SHAPES['constellation-cygnus'], 0.5); gs.position.set(-0.1, 1.55, 0); gs.rotation.x = -Math.PI / 2; g.add(gs); g.rotation.y = -0.9;
      this.game.collision.addCircle({ x, z, r: 1.05 }); add('constellation-cygnus', new THREE.Vector3(x, 1.7, z)); }
    // Sagittarius — the planisphere under the dome (waits for the other five)
    { const [x, z] = SPOT['constellation-sagittarius']; const g = new THREE.Group(); g.position.set(x, 0, z); this.add(g); g.add(put(cyl(0.4, 0.6, 0.9, 10, M.stoneDark, 0.4), 0, 0.45, 0)); const dial = cyl(0.8, 0.8, 0.08, 28, M.brass); dial.position.y = 0.95; g.add(dial); const gs = this.glowStars(SHAPES['constellation-sagittarius'], 0.62); gs.rotation.x = -Math.PI / 2; gs.position.y = 1.05; g.add(gs);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.01, 6, 48), M.glow(0xffd890, 1.6)); halo.rotation.x = Math.PI / 2; halo.position.y = 1.0; g.add(halo); this.game.collision.addCircle({ x, z, r: 0.85 }); add('constellation-sagittarius', new THREE.Vector3(x, 1.35, z), { range: 3.0 }); }
  }
  chartTexture(id) { const s = SHAPES[id]; const t = AssetManager.canvasTexture(512, (c, w, h) => { c.fillStyle = '#e9dcb8'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(80,60,30,.5)'; c.lineWidth = 2; c.strokeRect(10, 10, w - 20, h - 20); c.beginPath(); c.arc(w / 2, h / 2, 190, 0, TAU); c.stroke(); c.strokeStyle = 'rgba(40,40,90,.9)'; c.lineWidth = 3; for (const [a, b] of s.lines) { c.beginPath(); c.moveTo(w / 2 + s.stars[a][0] * 150, h / 2 - s.stars[a][1] * 150); c.lineTo(w / 2 + s.stars[b][0] * 150, h / 2 - s.stars[b][1] * 150); c.stroke(); } c.fillStyle = '#2a2a6a'; for (const [x, y, m] of s.stars) { c.beginPath(); c.arc(w / 2 + x * 150, h / 2 - y * 150, 4 + m * 5, 0, TAU); c.fill(); } }, { w: 512, h: 320 }); this.disposer.add(t); return t; }
  buildFallenStar() {
    const [x, z] = [28, -28], gy = this.heightAt(x, z), M = this.M; const g = new THREE.Group(); g.position.set(x, gy, z); this.add(g);
    const crater = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.35, 8, 24), new THREE.MeshStandardMaterial({ color: 0x2a2c34, roughness: 1 })); crater.rotation.x = Math.PI / 2; crater.scale.set(1, 1, 0.5); crater.position.y = 0.05; g.add(crater);
    const frag = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0xcfe8ff, emissive: 0x88c8ff, emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.4 })); frag.position.y = 0.38; frag.rotation.set(0.5, 0.3, 0.2); g.add(frag); const pl = new THREE.PointLight(0x9fd0ff, 7, 14, 1.8); pl.position.y = 1; g.add(pl);
    this.spinners.push({ update: (dt, t) => { frag.rotation.y += dt * 0.6; frag.position.y = 0.42 + Math.sin(t * 1.5) * 0.05; pl.intensity = 6 + Math.sin(t * 2.3); } });
    const sp = this.addParticles({ count: 40, box: [5, 3, 5], size: 0.09, color: 0xbfe0ff, drift: [0.5, 0.6, 0.5], speed: 0.6, flicker: 0.9, opacity: 1, minY: 0.2, seed: 8 }); sp.points.position.set(0, 0, 0); this.fields.pop(); sp.uniforms.uBox.value.set(5, 3, 5); this.updaters.push((dt, t, p) => { sp.uniforms.uTime.value += dt; sp.uniforms.uCenter.value.set(x, gy + 1.2, z); });
    this.addDiscovery('optional-star', { pos: new THREE.Vector3(x, gy + 0.5, z), range: 3.4, halo: 0xbfe0ff, haloSize: 1.2 });
  }
  buildBraziers() { const M = this.M; for (const [x, z] of [[-4, 20], [4, 20], [-12, -12], [12, -12]]) { const g = new THREE.Group(); g.position.set(x, 0, z); this.add(g); g.add(put(cyl(0.18, 0.28, 0.9, 8, M.iron), 0, 0.45, 0)); const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.28, 12), M.iron); bowl.position.y = 1.0; g.add(bowl); const fire = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), M.glow(0xff9a3a, 3)); fire.position.y = 1.25; fire.scale.y = 1.5; g.add(fire); const pl = new THREE.PointLight(0xff9a50, 5, 11, 1.8); pl.position.y = 1.5; g.add(pl); this.game.collision.addCircle({ x, z, r: 0.4 }); this.spinners.push({ update: (dt, t) => { fire.scale.set(1 + Math.sin(t * 9 + x) * 0.08, 1.5 + Math.sin(t * 11 + z) * 0.2, 1); pl.intensity = 4.5 + Math.sin(t * 7 + x) * 0.6; } }); } }
  buildShootingStars() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.12), new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.frustumCulled = false; this.add(m); let next = 5, life = -1, dir = new THREE.Vector3(), p0 = new THREE.Vector3(); const rng = this.rng; const cam = this.game.renderer.camera;
    this.spinners.push({ update: (dt, t) => { if (life < 0) { next -= dt; if (next <= 0) { const a = rng.range(0, TAU); p0.set(Math.cos(a) * 260 + cam.position.x, rng.range(120, 220), Math.sin(a) * 260 + cam.position.z); dir.set(-Math.cos(a) * 0.8 + rng.range(-0.3, 0.3), -0.35, -Math.sin(a) * 0.8 + rng.range(-0.3, 0.3)).normalize(); life = 0; next = rng.range(9, 22); } return; }
      life += dt; const k = life / 1.1; if (k >= 1) { life = -1; m.material.opacity = 0; return; } m.position.copy(p0).addScaledVector(dir, k * 260); m.lookAt(cam.position); m.rotateZ(Math.atan2(dir.y, 0.9)); m.material.opacity = Math.sin(k * Math.PI) * 0.85; } });
  }
}
