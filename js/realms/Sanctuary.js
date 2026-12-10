import * as THREE from 'three';
import { Realm, tick } from './Realm.js';
import { TerrainField } from '../environment/Terrain.js';
import { fbm2, smoothstep, TAU, Rng, lerp } from '../utils/MathUtils.js';
import { paint, merge, xform, lump, tube } from '../utils/GeometryUtils.js';
import { plantTrees, plantGrass, plantFlowers, plantBushes, plantRocks, plantWaterEdge, scatter } from '../environment/Vegetation.js';
import { box, cyl, put, archGeometry, portalSurface, labelSprite } from '../environment/EnvironmentAssets.js';
import { AssetManager } from '../core/AssetManager.js';
import { PORTALS, FINAL_LETTER, FINAL_CARD, ORDER } from '../content/story.js';
import { PROMPTS, LOCKED, TOASTS } from '../content/dialogue.js';

const RING = { evergarden: [-28, -10], lullaby: [-12.7, -27], archives: [12.7, -27], observatory: [28, -10] };
const WATER = { x: -22, z: 26, r: 6.5 };

/** Draws a small engraved glyph per realm (or a question mark) for portal keystones & plaques. */
function glyphTexture(kind, color = '#f6ecd0') {
  return AssetManager.canvasTexture(256, (c, w) => {
    c.clearRect(0, 0, w, w); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round'; c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 8; const m = w / 2;
    if (kind === 'unknown') { c.font = '700 190px "Playfair Display", Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', m, m + 12); }
    else if (kind === 'evergarden') { c.beginPath(); c.moveTo(m, 214); c.quadraticCurveTo(m - 100, 130, m, 36); c.quadraticCurveTo(m + 100, 130, m, 214); c.moveTo(m, 214); c.lineTo(m, 70); c.stroke(); }
    else if (kind === 'lullaby') { c.beginPath(); c.arc(92, 188, 28, 0, TAU); c.fill(); c.beginPath(); c.moveTo(118, 188); c.lineTo(118, 52); c.quadraticCurveTo(170, 66, 176, 118); c.stroke(); }
    else if (kind === 'archives') { c.strokeRect(58, 52, 140, 152); c.beginPath(); c.moveTo(128, 52); c.lineTo(128, 204); c.moveTo(80, 92); c.lineTo(110, 92); c.moveTo(80, 124); c.lineTo(110, 124); c.stroke(); }
    else { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 40 : 96; c.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r); } c.closePath(); c.stroke(); }
  });
}

class Portal {
  constructor(realm, def, pos, yaw) {
    this.realm = realm; this.def = def; this.group = new THREE.Group(); this.group.position.set(pos[0], realm.heightAt(pos[0], pos[1]), pos[1]); this.group.rotation.y = yaw; this.group.scale.setScalar(1.25); this.known = false; this.revealT = -1; this.reveal = 0; this.target = 0; this.complete = false;
    const M = realm.M, g = this.group; const H = 4.4, W = 2.05, depth = 1.3; this.height = H + W;
    g.add(put(box(7.4, 0.4, 3.0, M.stoneDark), 0, 0.14, 0.2));
    for (const s of [-1, 1]) { const px = s * (W + 0.45);
      g.add(put(box(0.9, H, depth, M.stone), px, 0.34 + H / 2, 0)); g.add(put(box(1.25, 0.55, 1.65, M.stoneDark), px, 0.62, 0)); g.add(put(box(1.15, 0.35, 1.55, M.stoneDark), px, 0.34 + H - 0.05, 0));
      realm.game.collision.addBox({ cx: pos[0] + Math.cos(yaw) * px * 1.25, cz: pos[1] - Math.sin(yaw) * px * 1.25, hx: 0.65 * 1.25, hz: 0.85 * 1.25, rot: yaw, id: 'portal-' + def.id }); }
    const arch = new THREE.Mesh(archGeometry(W, W + 0.9, depth), M.stone); arch.position.set(0, 0.34 + H - 0.2, 0); arch.castShadow = true; arch.receiveShadow = true; g.add(arch);
    const key = put(box(0.8, 1.0, 1.5, M.stoneDark), 0, 0.34 + H - 0.2 + W + 0.45, 0); g.add(key);
    this.surface = portalSurface(W * 2, H + W - 0.2, def.color); this.surface.position.set(0, 0.34, 0); g.add(this.surface);
    this.glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: true })); this.glyph.position.set(0, key.position.y, 0.77); g.add(this.glyph);
    this.glyph2 = this.glyph.clone(); this.glyph2.material = this.glyph.material; this.glyph2.position.z = -0.77; this.glyph2.rotation.y = Math.PI; g.add(this.glyph2);
    this.slab = put(box(2.7, 0.95, 0.16, M.stone), 0, 0.45, 3.0); this.slab.rotation.x = -0.45; g.add(this.slab);
    this.plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.78), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: true })); this.plaque.position.set(0, 0, 0.09); this.slab.add(this.plaque);
    this.light = new THREE.PointLight(def.color, 0, 16, 1.6); this.light.position.set(0, 3, 1.6); g.add(this.light); this.decorate(def.id);
    g.traverse(o => { if (o.isMesh && o !== this.surface && !o.userData.noOcclude) o.userData.ownerId = 'portal-' + def.id; });
    this.anchor = new THREE.Object3D(); this.anchor.position.set(0, 1.3, 0.8); g.add(this.anchor); realm.add(g);
    // keep passage blocked until the player steps through via interaction
    realm.game.collision.addBox({ cx: pos[0], cz: pos[1], hx: W * 1.25, hz: 0.5, rot: yaw, id: 'portal-gate-' + def.id });
    this.setState(false, true);
  }
  decorate(id) {
    const M = this.realm.M, g = this.group, rng = new Rng(id.length * 33), H = 4.4, W = 2.05;
    if (id === 'evergarden') {
      const parts = []; for (const s of [-1, 1]) { const px = s * (W + 0.45), pts = []; for (let i = 0; i <= 8; i++) pts.push([px + Math.sin(i * 0.9 + s) * 0.55 * (s < 0 ? 1 : -1), 0.4 + i * 0.5, 0.7 + Math.cos(i * 0.9) * 0.15]); const t = tube(pts, 0.05, 0.025, 5, 16); paint(t, 0x5b7a3c, 0.1, 1); parts.push(t);
        for (let i = 0; i < 14; i++) { const p = pts[Math.floor(rng.next() * pts.length)], l = lump(rng.range(0.16, 0.32), 1, 0.3, 2, i, [1, 0.6, 1]); xform(l, [p[0] + rng.range(-0.2, 0.2), p[1], p[2] + rng.range(-0.1, 0.2)]); paint(l, [0xc5e2a0, 0x9ccb7a, 0xe0f0b8][i % 3], 0.1, i); parts.push(l); } }
      const m = new THREE.Mesh(merge(parts), M.leaf); m.castShadow = true; g.add(m);
      const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.6 }), 18); const mm = new THREE.Matrix4(); for (let i = 0; i < 18; i++) { mm.setPosition(rng.range(-3.4, 3.4), 0.5 + rng.range(0, 0.4), rng.range(0.8, 1.8)); fl.setMatrixAt(i, mm); } g.add(fl);
    } else if (id === 'lullaby') {
      for (let i = 0; i < 7; i++) { const x = -1.5 + i * 0.5, len = rng.range(0.8, 1.6); const s = cyl(0.008, 0.008, len, 4, M.iron); s.position.set(x, 0.34 + H + 1.6 - Math.cos((x / 2.05) * 1.1) * 0.0 - len / 2 + 0.2 - Math.abs(x) * 0.2, 0.5); g.add(s); const b = cyl(0.05, 0.1, 0.22, 8, M.brass); b.position.set(x, s.position.y - len / 2 - 0.1, 0.5); b.userData.sway = i; g.add(b); (this.chimes ??= []).push([s, b]); }
      for (let i = 0; i < 2; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), M.glow(0xffb0d0, 1.4)); l.scale.y = 1.25; l.position.set((i ? 1 : -1) * 3.5, 3.0, 1.0); g.add(l); const st = cyl(0.01, 0.01, 1.2, 4, M.iron); st.position.set(l.position.x, 3.8, 1.0); g.add(st); }
      const bl = []; for (let i = 0; i < 16; i++) { const a = Math.PI * (i / 15), l = lump(0.2, 1, 0.3, 2, i, [1, 0.6, 1]); xform(l, [Math.cos(a) * (W + 0.3), 0.34 + H - 0.2 + Math.sin(a) * (W + 0.3), 0.7]); paint(l, [0xffc8dc, 0xfff0f6, 0xffd9e6][i % 3], 0.1, i); bl.push(l); } g.add(new THREE.Mesh(merge(bl), new THREE.MeshStandardMaterial({ map: this.realm.tex.leafPink, vertexColors: true, roughness: 0.8 })));
    } else if (id === 'archives') {
      const cols = [0x7a3b3b, 0x3b5a7a, 0x4a6a4a, 0x8a6a3a, 0x5a3b6a]; for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 4; k++) { const b = box(0.7 - k * 0.04, 0.16, 0.5, new THREE.MeshStandardMaterial({ color: cols[(k + (s > 0 ? 2 : 0)) % 5], roughness: 0.8 })); put(b, s * (W + 1.4) + rng.range(-0.08, 0.08), 0.36 + 0.08 + k * 0.17, 1.2, rng.range(-0.2, 0.2)); g.add(b); }
      for (const s of [-1, 1]) for (const y of [1.2, 3.2]) { const band = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 1.4), M.brass); band.position.set(s * (W + 0.45), y, 0); band.castShadow = true; g.add(band); }
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(W + 1.35, 0.05, 8, 64), M.brass); ring.position.set(0, 0.34 + H - 0.2, 0.9); ring.userData.spin = 0.12; g.add(ring); this.spinRing = ring;
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, o = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), M.glow(0x9fd0ff, 2)); o.position.set(Math.cos(a) * (W + 1.35), ring.position.y + Math.sin(a) * (W + 1.35), 0.9); ring.add(o); o.position.set(Math.cos(a) * (W + 1.35), Math.sin(a) * (W + 1.35), 0); }
      for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), M.glow(0x9fd0ff, 1.5)); o.position.set(s * (W + 0.45), 0.34 + H + 0.35, 0); g.add(o); }
    }
  }
  setState(known, instant = false, complete = false) {
    const wasKnown = this.known; this.known = known; this.complete = complete; this.target = known ? 1 : 0; if (instant) { this.reveal = this.target; this.surface.material.uniforms.uReveal.value = this.reveal; }
    const swap = () => { const kind = this.known ? this.def.id : 'unknown'; for (const m of [this.glyph.material, this.plaque.material]) { m.map?.dispose(); }
      this.glyph.material.map = glyphTexture(kind, this.known ? '#' + new THREE.Color(this.def.color).getHexString() : '#d8d4c8'); this.glyph.material.needsUpdate = true;
      this.plaque.material.map = this.known ? AssetManager.label(this.def.name, { sub: this.def.inscription, color: '#f6ecd0', font: '600 62px "Playfair Display", Georgia, serif', subFont: '400 30px "DM Sans", sans-serif', w: 1024, h: 320, glow: '#10150f', blur: 8 }) : glyphTexture('unknown', '#cfcabb');
      this.plaque.material.needsUpdate = true; this.light.color.set(this.def.color); this.light.intensity = this.known ? 14 : 0; };
    if (instant) swap(); else { this.pendingSwap = swap; }
  }
  playReveal() { this.revealT = 0; this.pendingSwapDone = false; this.known = true; this.target = 1; }
  update(dt, t) {
    const u = this.surface.material.uniforms; u.uTime.value = t + this.def.id.length * 3;
    if (this.revealT >= 0) { this.revealT += dt; const k = this.revealT / 3.4; u.uFlash.value = Math.sin(Math.min(1, k) * Math.PI) * 0.55; if (k > 0.35 && !this.pendingSwapDone) { this.pendingSwapDone = true; this.setState(true, true); } this.reveal = lerp(this.reveal, 1, 1 - Math.exp(-2 * dt)); if (k >= 1) { this.revealT = -1; u.uFlash.value = 0; } }
    else this.reveal = lerp(this.reveal, this.target, 1 - Math.exp(-2.5 * dt)); u.uReveal.value = this.reveal;
    if (this.spinRing) this.spinRing.rotation.z += dt * 0.12; if (this.chimes) for (const [s, b] of this.chimes) { b.rotation.z = Math.sin(t * 1.2 + b.userData.sway) * 0.1; }
  }
}

export class Sanctuary extends Realm {
  constructor(game) { super(game, 'sanctuary'); this.walkRadius = 56; this.walkHalf = 70; this.surface = 'stone'; this.portals = {}; }
  get spawn() { return { x: 0, z: 40, yaw: 0 }; }
  spawnFor(from) { const p = RING[from]; if (!p) return this.spawn; const d = Math.hypot(...p); const x = p[0] - (p[0] / d) * 7.5, z = p[1] - (p[1] / d) * 7.5; return { x, z, yaw: Math.atan2(-(p[0] - x), -(p[1] - z)) + Math.PI }; }
  async build(progress) {
    const rng = this.rng, game = this.game; progress(0.05, 'Raising the hills…');
    this.setupSky({ top: 0x3f86cc, mid: 0x86bde6, horizon: 0xe4ece6, ground: 0xa9bba8, sunDir: [0.62, 0.4, 0.28], sunColor: 0xffe6b8, cloud: 0.55, cloudShade: 0x8ea6c0, cloudSpeed: 0.003, haze: 0.8 },
      { sunIntensity: 3.4, skyColor: 0xb4d4f0, groundColor: 0x6b7a44, hemiIntensity: 0.85, fillColor: 0xa9c4e8, fillIntensity: 0.4, fog: 0xcad9d6, fogDensity: 0.0042, envIntensity: 0.6, shadowRange: 50 });
    this.game.renderer.setLook({ exposure: 1.0, sat: 1.12, contrast: 1.08, lift: [0.96, 1.0, 1.08], gain: [1.08, 1.02, 0.92], vignette: 0.26, bloom: 0.2 });
    const outward = id => { const p = RING[id], d = Math.hypot(...p); return [p[0] / d, p[1] / d]; };
    const spokes = Object.entries(RING).map(([id, p]) => { const o = outward(id); return [[0, 0], [p[0] * 0.4, p[1] * 0.4 + 1], [p[0] - o[0] * 7, p[1] - o[1] * 7]]; });
    const cobble = [[[0, 48], [0, 36], [1.5, 24], [0, 12], [0, 3]], ...spokes];
    const hills = Object.keys(RING).map(id => { const p = RING[id], o = outward(id); return [p[0] + o[0] * 15, p[1] + o[1] * 15]; });
    const field = { seed: 3, size: 380, base: (x, z) => { const r = Math.hypot(x, z); let h = 2.4 * fbm2(x * 0.016, z * 0.016, 4) + 0.7 * fbm2(x * 0.07 + 3, z * 0.07, 2);
        for (const [hx, hz] of hills) { const d = Math.hypot(x - hx, z - hz); h += 6.0 * Math.exp(-((d / 15) ** 2)); } return h + smoothstep(38, 66, r) * 7 + 0.9; },
      flats: [{ x: 0, z: 0, r: 17, h: 0, blend: 15 }, { x: 0, z: 40, r: 6, h: 0.05, blend: 9 }, ...Object.values(RING).map(p => ({ x: p[0], z: p[1], r: 8, h: 0.05, blend: 7 }))],
      cobblePaths: cobble, cobbleWidth: 2.8, pathWidth: 1, waterLevel: -0.62, waters: [{ x: WATER.x, z: WATER.z, r: WATER.r, sx: 1.25, sz: 1 }], waterDepth: 1.5, bank: 5, bowl: { r0: 66, r1: 200, h: 42 } };
    // plan trees first so the terrain can bake their shadows in
    const F = new TerrainField(field);
    const keepClear = (x, z) => { for (const [id, p] of Object.entries(RING)) { const d = Math.hypot(x - p[0], z - p[1]); if (d < 11) return false; const o = outward(id); const fx = p[0] - o[0] * 10, fz = p[1] - o[1] * 10; if (Math.hypot(x - fx, z - fz) < 9) return false; } return Math.hypot(x, z) > 19 && Math.hypot(x, z + 0) > 19; };
    const ok = (x, z, s = 0.2) => keepClear(x, z) && F.slope(x, z) < s && F.pathMask(x, z) < 0.05 && F.cobbleMask(x, z) < 0.05 && F.waterSdf(x, z) > 3.2 && Math.hypot(x - 0, z - 40) > 7;
    const trees = scatter({ rng, count: Math.round(70 * this.q.trees), r: 62, minDist: 6.5, accept: (x, z) => ok(x, z, 0.24) ? 1 : 0 });
    const far = scatter({ rng, count: Math.round(110 * this.q.trees), r: 112, minDist: 7.5, accept: (x, z) => { const r = Math.hypot(x, z); return r > 58 && r < 108 && F.slope(x, z) < 0.5 ? 1 : 0; } });
    const place = [];
    trees.forEach((p, i) => { const r = Math.hypot(p.x, p.z), y = F.height(p.x, p.z); const t = r > 40 && rng.chance(0.55) ? 'pine' : (rng.chance(0.28) ? 'birch' : 'oak'); place.push({ x: p.x, z: p.z, y, type: t }); });
    place.push({ x: 13, z: 33, y: F.height(13, 33), type: 'great', scale: 0.9 }, { x: -8, z: -41, y: F.height(-8, -41), type: 'great', scale: 0.85 });
    far.forEach(p => place.push({ x: p.x, z: p.z, y: F.height(p.x, p.z), type: rng.chance(0.6) ? 'pine' : 'oak', scale: rng.range(1.1, 1.9) }));
    const ao = place.map(p => ({ x: p.x, z: p.z, r: ({ oak: 4, pine: 2.6, birch: 2.4, great: 8 })[p.type] * (p.scale ?? 1), strength: 0.28 }));
    await tick(); progress(0.2, 'Laying stone paths…');
    this.setupTerrain(F, { palette: { grassA: 0x7aa244, grassB: 0xa4b44f, dry: 0xc2b25a, deep: 0x4a7a36, dirt: 0xc2ad86, rock: 0xd0c8ba, wet: 0x607040 }, aoSpots: ao, backdrop: { colors: [0x9db4bb, 0x889fb0, 0x7389a0], height: 150, radius: 520, fogColor: 0xcad9d6 } });
    await tick(); progress(0.35, 'Planting the hills…');
    const forest = plantTrees({ parent: this.root, textures: this.tex, quality: this.q, placements: place, seed: 11, variants: 3 });
    this.game.collision.addCircles(forest.colliders.filter(c => Math.hypot(c.x, c.z) < 70));
    await tick(); progress(0.5, 'Scattering stones and flowers…');
    const rocks = []; for (const p of scatter({ rng, count: 55, r: 58, minDist: 5, accept: (x, z) => ok(x, z, 0.3) ? 1 : 0 })) rocks.push({ x: p.x, z: p.z, y: F.height(p.x, p.z), scale: rng.range(0.5, 1.7) });
    // boulders flanking the entry path
    for (let i = 0; i < 14; i++) { const z = 46 - i * 4.4, side = rng.sign(), x = side * rng.range(3.2, 6) + Math.sin(z * 0.1) * 1.3; rocks.push({ x, z, y: F.height(x, z), scale: rng.range(0.35, 0.9) }); }
    const rk = plantRocks({ parent: this.root, textures: this.tex, rng, placements: rocks }); this.game.collision.addCircles(rk.colliders);
    const bush = scatter({ rng, count: Math.round(70 * this.q.trees), r: 58, minDist: 3.5, accept: (x, z) => ok(x, z, 0.3) ? 1 : 0 }).map(p => ({ x: p.x, z: p.z, y: F.height(p.x, p.z), scale: rng.range(0.8, 1.5) })); plantBushes({ parent: this.root, textures: this.tex, quality: this.q, rng, placements: bush });
    const patches = []; for (let i = 0; i < 14; i++) { const a = rng.next() * TAU, d = rng.range(18, 52), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!ok(x, z, 0.3)) continue; patches.push({ x, z, r: rng.range(4, 9), count: 150, kind: rng.pick(['daisy', 'daisy', 'bell', 'spike']), colors: rng.pick([[0xffffff, 0xfff2b8], [0xf7a8c8, 0xffd0e0], [0xb7a6f0, 0xd9ccff], [0xffe066, 0xffc94d]]) }); }
    for (let i = 0; i < 10; i++) { const z = 44 - i * 4, s = rng.sign(); patches.push({ x: s * rng.range(4.5, 8) , z, r: 3, count: 40, kind: 'daisy', colors: [0xffffff, 0xfff2b8] }); }
    plantFlowers({ parent: this.root, field: this.field, rng, quality: this.q, patches, accept: (x, z) => this.field.pathMask(x, z) < 0.1 && this.field.cobbleMask(x, z) < 0.05 && this.field.waterSdf(x, z) > 1.5 && this.field.slope(x, z) < 0.3 });
    plantGrass({ parent: this.root, field: this.field, rng, quality: this.q, extent: 62, count: 60000, density: (x, z) => { if (this.field.cobbleMask(x, z) > 0.1 || this.field.waterSdf(x, z) < 0.6 || this.field.slope(x, z) > 0.3) return 0; const r = Math.hypot(x, z); return (r < 16 ? 0.35 : 1) * (1 - this.field.pathMask(x, z)); }, colorA: 0x9bc16a, colorB: 0xd0d66e });
    plantWaterEdge({ parent: this.root, field: this.field, rng, quality: this.q, center: [WATER.x, WATER.z], extent: 16, reeds: 120, pads: 24 });
    this.setupWater({ shallow: 0x7fd0c2, deep: 0x1e6a78, extent: 70, strength: 0.9 });
    await tick(); progress(0.7, 'Raising the portals…');
    this.buildHeart(); this.buildPortals(); this.buildProps(rng, F);
    this.addParticles({ count: 180, box: [50, 9, 50], size: 0.07, color: 0xfff6d0, drift: [1.2, 0.6, 1.2], speed: 0.25, opacity: 0.55, minY: 0.4 });
    const sh = this.addShafts(); for (let i = 0; i < 3; i++) sh.add({ from: [14 + i * 7, 13, -26 + i * 9], to: [6 + i * 7, 0, -20 + i * 9], width: 5, intensity: 0.05, seed: i * 2 });
    this.addPortalInteractions(); this.addLetter(); this.refresh(true);
    // collisions for pond banks are handled by walkability (depth). Hand off.
    progress(1, 'Ready');
  }
  buildHeart() {
    const M = this.M, g = new THREE.Group(); g.name = 'heart'; this.add(g);
    const dais = cyl(8.2, 8.6, 0.16, 48, M.stoneDark, 0.3); put(dais, 0, 0.06, 0, 0, false); g.add(dais); const inner = cyl(6.6, 7, 0.1, 48, M.stone, 0.3); put(inner, 0, 0.17, 0, 0, false); g.add(inner);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, x = Math.cos(a) * 6.3, z = Math.sin(a) * 6.3; const h = 2.6 + (i % 3) * 0.5; const s = box(0.85, h, 0.5, M.stone); put(s, x, 0.2 + h / 2, z, -a + Math.PI / 2); s.rotation.z = (i % 2 ? 0.03 : -0.03); g.add(s); this.game.collision.addCircle({ x, z, r: 0.5, kind: 'stone' });
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: this.tex.rune, color: 0xffe6a8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); rune.position.set(0, h * 0.2, 0.26); s.add(rune); }
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 9, 4, 1), M.stone); ob.geometry = (g2 => { const x = new THREE.CylinderGeometry(0.5, 1.05, 9, 4, 1); x.rotateY(Math.PI / 4); return x; })(); ob.position.set(0, 4.7, 0); ob.castShadow = ob.receiveShadow = true; g.add(ob);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), M.brass); cap.rotation.y = Math.PI / 4; cap.position.set(0, 9.7, 0); cap.castShadow = true; g.add(cap);
    this.ringGroup = new THREE.Group(); this.ringGroup.position.set(0, 11.6, 0); g.add(this.ringGroup);
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.25 + i * 0.35, 0.035, 8, 64), M.brass); r.rotation.set(i * 1.05, i * 0.6, 0); r.userData.s = 0.18 + i * 0.07; this.ringGroup.add(r); }
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), M.glow(0xffd98a, 1.8)); this.ringGroup.add(this.core); this.coreLight = new THREE.PointLight(0xffd98a, 6, 30, 1.6); this.ringGroup.add(this.coreLight);
    this.game.collision.addCircle({ x: 0, z: 0, r: 1.25, kind: 'obelisk' });
    this.updaters.push((dt, t) => { this.ringGroup.children.forEach((c, i) => { if (c.userData.s) { c.rotation.x += dt * c.userData.s; c.rotation.y += dt * c.userData.s * 0.7; } }); this.ringGroup.position.y = 11.6 + Math.sin(t * 0.6) * 0.15; const k = this.game.progression.allComplete ? 1 : 0.35; this.core.material.emissiveIntensity = 1.2 + k * 1.6 + Math.sin(t * 1.5) * 0.25; this.coreLight.intensity = 3 + 7 * k; });
  }
  buildPortals() {
    for (const def of PORTALS) { const p = RING[def.id], o = Math.hypot(...p), yaw = Math.atan2(p[0] / o, p[1] / o) + Math.PI; this.portals[def.id] = new Portal(this, def, p, yaw); }
    this.updaters.push((dt, t) => { for (const p of Object.values(this.portals)) p.update(dt, t); });
  }
  buildProps(rng, F) {
    const M = this.M;
    // lanterns marking the arrival path
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const z = 44 - i * 7, x = s * 3.4, y = this.heightAt(x, z); const post = cyl(0.07, 0.09, 1.7, 6, M.iron); put(post, x, y + 0.85, z); this.add(post);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), M.glow(0xffd9a0, 1.1)); lamp.position.set(x, y + 1.85, z); this.add(lamp); const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 4), M.iron); cap.rotation.y = Math.PI / 4; cap.position.set(x, y + 2.12, z); this.add(cap); this.game.collision.addCircle({ x, z, r: 0.14, kind: 'post' }); }
    // fallen log + bench near the pond
    const logG = new THREE.CylinderGeometry(0.32, 0.36, 3.6, 10); logG.rotateZ(Math.PI / 2); const log = new THREE.Mesh(logG, M.bark); put(log, -14, this.heightAt(-14, 27) + 0.3, 27, 0.5); this.add(log); this.game.collision.addBox({ cx: -14, cz: 27, hx: 1.8, hz: 0.4, rot: 0.5 });
    const by = this.heightAt(-8, 38), bench = new THREE.Group(); const seat = box(2.0, 0.08, 0.55, M.wood); put(seat, 0, 0.5, 0); const back = box(2.0, 0.5, 0.06, M.wood); put(back, 0, 0.85, -0.25); bench.add(seat, back); for (const s of [-0.85, 0.85]) bench.add(put(box(0.08, 0.5, 0.5, M.woodDark), s, 0.25, 0)); bench.position.set(-8, by, 38); bench.rotation.y = Math.PI * 0.85; this.add(bench); this.game.collision.addBox({ cx: -8, cz: 38, hx: 1.05, hz: 0.4, rot: Math.PI * 0.85 });
  }
  addPortalInteractions() {
    for (const def of PORTALS) { const portal = this.portals[def.id]; const prog = this.game.progression;
      this.addInteractable({ id: 'portal-' + def.id, kind: 'portal', label: () => (prog.isKnown(def.id) ? def.name : '?'), anchor: portal.anchor, range: 5.2, cone: 0.1, vRange: 4, priority: 2, ignore: [portal.group], prompt: PROMPTS.portal,
        requires: () => prog.isKnown(def.id) && !portal.revealing ? { ok: true } : { ok: false, reason: LOCKED.portalSealed }, done: () => false, onInteract: () => this.game.enterRealm(def.id) }); }
  }
  addLetter() {
    const M = this.M, g = new THREE.Group(); const y = this.heightAt(0, 3.8); g.position.set(0, y, 3.8); this.add(g);
    const base = box(0.9, 0.9, 0.7, M.stone); put(base, 0, 0.45, 0); const top = box(1.1, 0.12, 0.85, M.stoneDark); put(top, 0, 0.95, 0); top.rotation.x = -0.25; g.add(base, top);
    this.letterMesh = new THREE.Group(); const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), M.paper); paper.rotation.x = -Math.PI / 2 - 0.25; paper.position.set(0, 1.04, 0.03); const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), new THREE.MeshStandardMaterial({ color: 0x8a1f2b, roughness: 0.4 })); seal.position.set(0, 1.07, 0.03); seal.rotation.x = -0.25; this.letterMesh.add(paper, seal);
    this.letterGlow = this.makeHalo(0xffe3a0, 1.8); this.letterGlow.position.set(0, 1.25, 0.03); this.letterMesh.add(this.letterGlow); g.add(this.letterMesh); this.game.collision.addBox({ cx: 0, cz: 3.8, hx: 0.55, hz: 0.45 });
    const anchor = new THREE.Vector3(0, y + 1.1, 3.8); this.letterIt = this.addInteractable({ id: 'final-letter', kind: 'letter', label: FINAL_CARD.title, anchor, range: 3.6, prompt: PROMPTS.letter, visible: () => this.game.progression.allComplete, done: () => this.save.hasFlag('final-letter-read'), onInteract: () => this.game.ui.showLetter({ eyebrow: FINAL_CARD.eyebrow, title: FINAL_CARD.title, body: FINAL_LETTER }) });
    this.updaters.push((dt, t) => { const on = this.game.progression.allComplete; this.letterMesh.visible = on; if (on && !this.save.hasFlag('final-letter-read')) { this.letterGlow.visible = true; this.letterGlow.material.opacity = 0.5 + 0.2 * Math.sin(t * 2); } else this.letterGlow.visible = false; });
  }
  /** Sync portal visuals with save state. `instant` = no animation (first build). */
  refresh(instant = false) {
    const prog = this.game.progression; this.pendingReveals = [];
    for (const id of ORDER) { const p = this.portals[id], known = prog.isKnown(id), seen = id === 'evergarden' || this.save.hasFlag(`portal-seen-${id}`);
      if (known && seen) p.setState(true, true, prog.isComplete(id)); else p.setState(false, true); if (known && !seen) this.pendingReveals.push(id); }
  }
  onEnter() {
    this.refresh(true);
    if (this.pendingReveals?.length) { const list = [...this.pendingReveals]; this.revealTimer = setTimeout(() => { list.forEach((id, i) => setTimeout(() => { this.portals[id]?.playReveal(); this.save.flag(`portal-seen-${id}`); this.game.audio?.portalReveal?.(); }, i * 1500)); this.game.ui.toast(TOASTS.portalSurfaced, 4200); }, 1800); }
  }
  onExit() { clearTimeout(this.revealTimer); }
  dispose() { clearTimeout(this.revealTimer); super.dispose(); }
}
