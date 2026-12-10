import * as THREE from 'three';
import { Realm, tick } from './Realm.js';
import { TerrainField } from '../environment/Terrain.js';
import { fbm2, smoothstep, TAU, Rng, lerp } from '../utils/MathUtils.js';
import { paint, merge, xform, lump, tube } from '../utils/GeometryUtils.js';
import { plantTrees, plantGrass, plantFlowers, plantBushes, plantRocks, plantWaterEdge, scatter, makeRockGeometries } from '../environment/Vegetation.js';
import { box, cyl, put, archGeometry } from '../environment/EnvironmentAssets.js';
import { SEEDS } from '../content/original.js';
import { LOCKED, PROMPTS, TOASTS } from '../content/dialogue.js';

const L = 0.2;                                  // water level
const SEED_POS = { 'seed-k': [10.5, 52.5], 'seed-a': [-13.5, 21.5], 'seed-r': [-27.4, 4.6], 'seed-m': [33.5, -6.5], 'seed-i': [-28, -32], 'seed-c': [6, -58.6] };
const STREAM = [[-52, 36], [-34, 32], [-12, 26], [8, 30], [28, 38], [46, 38]];

/** Evergarden — memories & beginnings. Rolling meadows, a stream, ruins, a hidden clearing and a summit tree. */
export class Evergarden extends Realm {
  constructor(game) { super(game, 'evergarden'); this.walkRadius = 80; this.walkHalf = 96; this.surface = 'grass'; this.rubbleCleared = game.save.hasFlag('rubble-cleared'); this.seedGroups = {}; }
  get spawn() { return { x: 0, z: 62, yaw: 0 }; }
  surfaceAt(x, z) { if (this.onDeck(x, z)) return 'wood'; return this.field.pathMask(x, z) > 0.45 ? 'dirt' : 'grass'; }
  async build(progress) {
    const rng = this.rng, G = this.game, save = this.save; progress(0.05, 'Warming the morning light…');
    this.setupSky({ top: 0x2f7fd0, mid: 0x7fb9e8, horizon: 0xf0efdc, ground: 0xb2c4a4, sunDir: [-0.5, 0.42, -0.52], sunColor: 0xffe2a8, cloud: 0.42, cloudShade: 0x9cb2c8, cloudSpeed: 0.0025, haze: 1.0 },
      { sunIntensity: 3.7, skyColor: 0xb0d2f2, groundColor: 0x5f7a3a, hemiIntensity: 0.8, fillColor: 0xa8c4e6, fillIntensity: 0.38, fog: 0xd8e2cf, fogDensity: 0.0036, envIntensity: 0.62, shadowRange: 52 });
    G.renderer.setLook({ exposure: 1.02, sat: 1.16, contrast: 1.08, lift: [0.95, 1.0, 1.08], gain: [1.1, 1.03, 0.9], vignette: 0.3, bloom: 0.24 });
    const base = (x, z) => 3.0 * fbm2(x * 0.013, z * 0.013, 4) + 1.1 * fbm2(x * 0.05 + 9, z * 0.05, 2) + 0.8 + smoothstep(30, -70, z) * 3.5 + 10 * Math.exp(-((Math.hypot(x - 6, z + 62) / 17) ** 2));
    const flat = (x, z, r, blend, h) => ({ x, z, r, blend, h: h ?? base(x, z) });
    const trails = {
      main: [[0, 68], [1, 58], [-5, 48], [-4, 38], [-2, 28.5], [4, 20], [11, 8], [5, -6], [-6, -18], [-10, -30], [-4, -44], [3, -55], [6, -58]],
      ruins: [[4, 20], [-8, 17], [-18, 12], [-23.5, 8]], clearing: [[11, 8], [20, 3], [28, -3], [33, -6]], hut: [[-6, -18], [-16, -25], [-24, -30], [-28, -31]], moss: [[-23.5, 8], [-34, 2], [-45, -4]] };
    const field = new TerrainField({ seed: 5, size: 420, base, paths: Object.values(trails), pathWidth: 2.9, waterLevel: L, waterDepth: 1.8, waterDepthRamp: 2.2, bank: 7,
      waters: [{ pts: STREAM, width: 3.6 }, { x: 41, z: -12.5, r: 4.4 }, { x: 54, z: 38, r: 8, sx: 1.25 }],
      flats: [flat(0, 68, 7, 8), flat(-24, 8, 6, 8), flat(-28, -32, 6, 6), flat(33, -6, 8, 8), flat(6, -58, 5, 6), flat(-46, -4, 4, 6), flat(41, -12.5, 9, 10, L + 0.55), flat(54, 38, 12, 10, L + 0.6), flat(-52, 36, 4, 8, L + 0.5)],
      bowl: { r0: 84, r1: 230, h: 60 } });
    progress(0.12, 'Planning the groves…');
    const free = [[0, 66, 9], [-24, 8, 12], [-28, -32, 9], [33, -6, 9.5], [6, -58, 11], [-46, -4, 5], [-2, 28, 8], [10.5, 52.5, 3.5], [-13.5, 21.5, 3.5], [41, -12.5, 8]];
    const clear = (x, z, pad = 0) => { for (const [fx, fz, fr] of free) if (Math.hypot(x - fx, z - fz) < fr + pad) return false; return true; };
    const land = (x, z, s = 0.22) => field.slope(x, z) < s && field.pathMask(x, z) < 0.07 && field.waterSdf(x, z) > 3.0;
    const place = [];
    const trees = scatter({ rng, count: Math.round(250 * this.q.trees), r: 94, minDist: 6.2, accept: (x, z) => { if (!clear(x, z) || !land(x, z, 0.26)) return 0; const grove = fbm2(x * 0.03 + 7, z * 0.03, 2) * 0.5 + 0.5; return 0.25 + grove * 0.9; } });
    for (const p of trees) { const y = field.height(p.x, p.z), r = Math.hypot(p.x, p.z); const t = (r > 62 || p.z < -40) && rng.chance(0.55) ? 'pine' : rng.chance(0.24) ? 'birch' : 'oak'; place.push({ x: p.x, z: p.z, y, type: t }); }
    place.push({ x: 6, z: -62.4, y: field.height(6, -62.4), type: 'great', scale: 1.55 }, { x: 8.5, z: 54, y: field.height(8.5, 54), type: 'birch', scale: 1.15 });
    for (const p of scatter({ rng, count: Math.round(130 * this.q.trees), r: 150, minDist: 8, accept: (x, z) => { const r = Math.hypot(x, z); return r > 82 && r < 145 ? 1 : 0; } })) place.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), type: rng.chance(0.65) ? 'pine' : 'oak', scale: rng.range(1.1, 2.0) });
    const ao = place.map(p => ({ x: p.x, z: p.z, r: ({ oak: 4, pine: 2.6, birch: 2.4, great: 10 })[p.type] * (p.scale ?? 1), strength: 0.3 }));
    await tick(); progress(0.22, 'Shaping the hills…');
    this.setupTerrain(field, { palette: { grassA: 0x5d9a36, grassB: 0x8db843, dry: 0xb9b24e, deep: 0x2f6c2e, dirt: 0xc4a77a, rock: 0xc9c2b4, wet: 0x4f7a3a }, aoSpots: ao, backdrop: { colors: [0x93acb4, 0x7e9aab, 0x6a869c], height: 170, radius: 560, fogColor: 0xd8e2cf } });
    this.field = field; await tick(); progress(0.36, 'Planting the groves…');
    const forest = plantTrees({ parent: this.root, textures: this.tex, quality: this.q, placements: place, seed: 21, variants: 3 }); G.collision.addCircles(forest.colliders.filter(c => Math.hypot(c.x, c.z) < 95));
    await tick(); progress(0.5, 'Scattering stones…');
    const rocks = []; const addRock = (x, z, s, o = {}) => rocks.push({ x, z, y: field.height(x, z), scale: s, ...o });
    for (const p of scatter({ rng, count: 70, r: 90, minDist: 5, accept: (x, z) => clear(x, z) && land(x, z, 0.3) ? 1 : 0 })) addRock(p.x, p.z, rng.range(0.5, 1.6));
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; addRock(20 + Math.cos(a) * 3 + rng.range(-1, 1), -30 + Math.sin(a) * 3 + rng.range(-1, 1), rng.range(1.2, 2.4), { sy: 1.6 }); } // standing-stone cluster
    for (let i = 0; i < 8; i++) addRock(-52 + rng.range(-3.5, 3.5), 37 + rng.range(-3, 3), rng.range(0.8, 1.9)); // spring rocks
    const mossRocks = [[-47.5, -2.6, 2.0], [-44.8, -6.2, 1.5], [-48.4, -5.6, 1.8], [-43.4, -2.2, 1.2]]; for (const [x, z, s] of mossRocks) addRock(x, z, s, { sy: 1.1 });
    addRock(8.2, 51, 1.1); addRock(12.6, 54, 0.9); addRock(-15.2, 20, 0.9); addRock(-11.5, 23.2, 0.8); addRock(-12.4, 19.4, 0.55);
    const rk = plantRocks({ parent: this.root, textures: this.tex, rng, placements: rocks }); G.collision.addCircles(rk.colliders);
    const bushP = []; for (const p of scatter({ rng, count: Math.round(120 * this.q.trees), r: 88, minDist: 3.4, accept: (x, z) => clear(x, z) && land(x, z, 0.3) ? 1 : 0 })) bushP.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), scale: rng.range(0.8, 1.6) });
    for (let a = 0; a < TAU; a += 0.32) { if (Math.abs(((a - Math.PI + Math.PI) % TAU) - Math.PI) < 0.5) continue; const x = 33 + Math.cos(a) * 10.2, z = -6 + Math.sin(a) * 10.2; if (field.waterSdf(x, z) > 1) bushP.push({ x, z, y: field.height(x, z), scale: rng.range(1.5, 2.2) }); }
    for (const [x, z] of [[9, 50], [12.2, 51.4], [8.4, 56], [13, 55.6]]) bushP.push({ x, z, y: field.height(x, z), scale: 1.5 });
    plantBushes({ parent: this.root, textures: this.tex, quality: this.q, rng, placements: bushP });
    progress(0.62, 'Sowing flower fields…');
    const P = (x, z, r, count, kind, colors, scale) => ({ x, z, r, count, kind, colors, scale }); const W = [0xffffff, 0xfff4c2], PK = [0xf6a6c6, 0xffd0e2, 0xffffff], BL = [0x9fb0f2, 0xc7d2ff, 0xffffff], YL = [0xffd54a, 0xffe58a], OR = [0xff9a52, 0xffc27a];
    const patches = [P(-30, 48, 12, 260, 'daisy', W), P(28, 24, 10, 220, 'bell', PK), P(-10, -8, 9, 200, 'spike', BL), P(14, -40, 9, 200, 'daisy', YL), P(33, -6, 6.5, 260, 'daisy', [0xffffff, 0xc7d2ff, 0xf6a6c6]), P(6, -52, 8, 220, 'daisy', YL), P(-28, -26, 7, 150, 'bell', OR), P(18, 50, 8, 160, 'daisy', W), P(-4, 60, 6, 110, 'daisy', PK), P(-20, 18, 8, 160, 'spike', [0xc7a2f0, 0xe0c8ff]), P(-46, -4, 4, 90, 'daisy', W, 0.8), P(40, 20, 9, 140, 'bell', BL), P(-4, 8, 5, 110, 'daisy', W)];
    for (let i = 0; i < 24; i++) { const pts = trails.main, p = pts[Math.floor(rng.next() * pts.length)]; patches.push(P(p[0] + rng.range(-5, 5), p[1] + rng.range(-4, 4), 3, 55, rng.pick(['daisy', 'bell', 'spike']), rng.pick([W, PK, BL, YL]))); }
    plantFlowers({ parent: this.root, field, rng, quality: this.q, patches, accept: (x, z) => field.pathMask(x, z) < 0.12 && field.waterSdf(x, z) > 1.3 && field.slope(x, z) < 0.3 && Math.hypot(x, z) < 90 });
    plantGrass({ parent: this.root, field, rng, quality: this.q, extent: 92, count: 95000, colorA: 0x93bd5c, colorB: 0xcbd468, density: (x, z) => { if (field.waterSdf(x, z) < 0.5 || field.slope(x, z) > 0.34) return 0; return (1 - field.pathMask(x, z)) * (0.55 + 0.45 * (fbm2(x * 0.02, z * 0.02, 2) * 0.5 + 0.5)); } });
    plantWaterEdge({ parent: this.root, field, rng, quality: this.q, center: [0, 20], extent: 70, reeds: 280, pads: 40 });
    this.setupWater({ shallow: 0x7fd0b8, deep: 0x1f6670, extent: 105, strength: 0.95 });
    await tick(); progress(0.74, 'Building small things…');
    this.buildBridge(); this.buildRuins(); this.buildHut(); this.buildClearingDetails(rng); this.buildSpringAndLogs(rng);
    this.addGateway({ x: 0, z: 68.5, yaw: Math.PI, color: 0xf0c978 }); this.buildSeeds(); this.buildMoss();
    this.addParticles({ count: 220, box: [60, 10, 60], size: 0.065, color: 0xfff3c0, drift: [1.6, 0.8, 1.6], speed: 0.22, opacity: 0.6, minY: 0.4 });
    this.addParticles({ count: 26, box: [50, 5, 50], size: 0.16, color: 0xff9a4a, color2: 0xfff2d8, drift: [4, 1.2, 4], speed: 0.9, opacity: 0.9, additive: false, minY: 0.6, shape: 'petal', seed: 9 });
    this.addParticles({ count: 50, box: [40, 12, 40], size: 0.14, color: 0x9bc45a, color2: 0xd8c860, drift: [1.5, 0.3, 1.5], speed: 0.5, fall: 0.35, opacity: 0.85, additive: false, minY: 0, shape: 'petal', seed: 4 });
    const sh = this.addShafts(); [[-18, 10], [14, -14], [-6, 40], [26, 14], [-30, -22]].forEach(([x, z], i) => sh.add({ from: [x - 12, 17, z - 12], to: [x + 2, 0, z + 2], width: 5.5, intensity: 0.075, seed: i * 1.7 }));
    progress(1, 'Ready');
  }
  // ---------- structures
  buildBridge() {
    const M = this.M, A = [-3.3, 32.6], B = [0.3, 24.4], cx = (A[0] + B[0]) / 2, cz = (A[1] + B[1]) / 2, dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz), rot = Math.atan2(dx, dz), y = L + 0.78;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = rot; this.add(g);
    const deck = box(2.4, 0.14, len + 0.4, M.wood, 0.8); put(deck, 0, y - 0.07, 0); g.add(deck);
    for (let i = 0; i < 4; i++) { const b = box(0.22, 0.4, len * 0.96, M.woodDark); put(b, i < 2 ? -1.0 : 1.0, y - 0.32, 0); if (i % 2) b.visible = false; g.add(b); }
    for (const s of [-1, 1]) { for (let k = 0; k <= 6; k++) { const p = cyl(0.06, 0.07, 1.0, 6, M.woodDark); put(p, s * 1.22, y + 0.5, -len / 2 + k * len / 6); g.add(p); } g.add(put(box(0.1, 0.09, len, M.wood), s * 1.22, y + 0.95, 0)); g.add(put(box(0.07, 0.06, len, M.wood), s * 1.22, y + 0.55, 0));
      const lat = [Math.cos(rot) * s * 1.3, -Math.sin(rot) * s * 1.3]; this.game.collision.addBox({ cx: cx + lat[0], cz: cz + lat[1], hx: 0.1, hz: len / 2, rot, id: 'bridge-rail' }); }
    this.addDeck({ cx, cz, hx: 1.2, hz: len / 2 + 0.1, rot, y });
  }
  buildRuins() {
    const M = this.M, cx = -24, cz = 8, gy = this.heightAt(cx, cz), rng = new Rng(77); const g = new THREE.Group(); g.position.set(cx, gy, cz); this.add(g);
    const floor = box(8.4, 0.1, 7.2, M.stoneDark, 0.6); put(floor, 0, 0.02, 0, 0, false); g.add(floor);
    const wall = (x, z, len, h, rot, thick = 0.7) => { const n = Math.max(1, Math.round(len / 1.4)), seg = len / n; for (let i = 0; i < n; i++) { const hh = h * (0.45 + 0.55 * rng.next()), lx = -len / 2 + seg * (i + 0.5); const b = box(seg + 0.02, hh, thick, M.stone, 0.5); put(b, cx + x + Math.cos(rot) * lx, gy + hh / 2, cz + z - Math.sin(rot) * lx, rot); this.occluders.add(b); } this.game.collision.addBox({ cx: cx + x, cz: cz + z, hx: len / 2, hz: thick / 2, rot, id: 'ruin-wall' }); };
    wall(0, -3.5, 8.4, 3.2, 0); wall(-4.2, 0, 7.2, 3.6, Math.PI / 2); wall(-2.6, 3.5, 3.2, 1.6, 0); wall(2.8, 3.5, 2.6, 1.2, 0); wall(4.2, -1.8, 3.4, 2.2, Math.PI / 2);
    for (const [x, z] of [[-1.2, 3.6], [1.2, 3.6]]) { const p = cyl(0.42, 0.5, 3.2, 10, M.stone, 0.4); put(p, x, 1.6, z); g.add(p); this.game.collision.addCircle({ x: cx + x, z: cz + z, r: 0.5 }); }
    const arc = new THREE.Mesh(archGeometry(0.9, 1.4, 0.7), M.stone); arc.position.set(0, 3.2, 3.6); arc.scale.set(1, 1, 1); arc.castShadow = true; g.add(arc);
    const half = new THREE.Mesh(archGeometry(0.9, 1.4, 0.7, 14), M.stone); half.position.set(-3.2, 2.2, 3.6); half.rotation.z = 0.4; half.scale.set(0.5, 0.5, 1); half.visible = false; g.add(half);
    const fb = [[-1.8, -0.4, 0.5], [2.2, 1.0, 0.4], [0.6, 2.4, 0.35], [-3, 2, 0.3]]; for (const [x, z, s] of fb) { const b = box(s * 2.2, s * 1.2, s * 1.6, M.stoneDark); put(b, x, s * 0.6, z, rng.range(0, 3)); b.rotation.z = rng.range(-0.15, 0.15); g.add(b); this.game.collision.addCircle({ x: cx + x, z: cz + z, r: s * 1.0 }); }
    // rubble pile covering the alcove in the north-west corner
    const px = SEED_POS['seed-r'][0], pz = SEED_POS['seed-r'][1], py = this.heightAt(px, pz); this.rubble = { rocks: [], cleared: this.rubbleCleared, c: [px, pz, py], t: -1, col: null };
    if (!this.rubbleCleared) {
      const geos = makeRockGeometries(new Rng(5), 3, { mossy: true }), mat = new THREE.MeshStandardMaterial({ map: this.tex.rock, vertexColors: true, roughness: 0.95 });
      for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + rng.range(-0.3, 0.3), d = i < 6 ? rng.range(0.5, 1.4) : rng.range(0, 0.6), s = i < 6 ? rng.range(0.55, 0.9) : rng.range(0.6, 0.85); const m = new THREE.Mesh(geos[i % 3], mat); m.position.set(px + Math.cos(a) * d, py + (i < 6 ? 0.25 : 0.7 + rng.range(0, 0.3)), pz + Math.sin(a) * d); m.scale.set(s * 1.1, s * 0.9, s); m.rotation.set(rng.range(-0.3, 0.3), rng.range(0, 6), rng.range(-0.3, 0.3)); m.castShadow = m.receiveShadow = true; m.userData.noOcclude = true; this.add(m); this.rubble.rocks.push({ m, dir: new THREE.Vector2(Math.cos(a + 1.3), Math.sin(a + 1.3)), s, p0: m.position.clone(), spin: new THREE.Vector3(rng.range(-3, 3), rng.range(-3, 3), rng.range(-3, 3)) }); }
      this.rubble.col = this.game.collision.addCircle({ x: px, z: pz, r: 1.75, kind: 'rubble' });
    }
    const G = this.game, save = this.save, rub = this.rubble;
    this.addInteractable({ id: 'rubble', kind: 'rubble', label: 'Fallen stone', anchor: new THREE.Vector3(px, py + 1.0, pz), range: 3.8, prompt: PROMPTS.rubble, visible: () => !rub.cleared, halo: null,
      requires: () => (save.has('seed-k') && save.has('seed-a') ? { ok: true } : { ok: false, reason: LOCKED.rubble }), onInteract: () => this.clearRubble() });
    this.updaters.push((dt) => this._updateRubble(dt));
  }
  clearRubble() {
    const r = this.rubble; if (r.cleared) return; r.cleared = true; r.t = 0; this.rubbleCleared = true; this.save.flag('rubble-cleared'); this.game.collision.remove(r.col); this.game.audio.discovery('optional'); this.game.ui.toast(TOASTS.rubbleMoved, 3200);
  }
  _updateRubble(dt) {
    const r = this.rubble; if (r.t < 0) return; r.t += dt; const k = Math.min(1, r.t / 2.2), e = 1 - (1 - k) ** 3;
    for (const o of r.rocks) { o.m.position.set(o.p0.x + o.dir.x * 3.2 * e, o.p0.y - 0.35 * e * e + Math.sin(e * Math.PI) * 0.5, o.p0.z + o.dir.y * 3.2 * e); o.m.rotation.x += o.spin.x * dt * (1 - k); o.m.rotation.y += o.spin.y * dt * (1 - k); const sc = o.s * (1 - Math.max(0, (k - 0.55) / 0.45)); o.m.scale.setScalar(Math.max(0.001, sc)); }
    if (k >= 1) { for (const o of r.rocks) { o.m.removeFromParent(); } r.rocks.length = 0; r.t = -1; }
  }
  buildHut() {
    const M = this.M, cx = -28, cz = -32, gy = this.heightAt(cx, cz), dy = gy + 0.28; const g = new THREE.Group(); g.position.set(cx, 0, cz); this.add(g);
    g.add(put(box(5.2, 0.3, 5.2, M.wood, 0.7), 0, dy - 0.15, 0)); this.addDeck({ cx, cz, hx: 2.6, hz: 2.6, y: dy });
    for (const [x, z] of [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]]) { const p = cyl(0.13, 0.15, 3.0, 8, M.woodDark); put(p, x, dy + 1.5, z); g.add(p); this.game.collision.addCircle({ x: cx + x, z: cz + z, r: 0.18 }); const rail = box(0.06, 0.06, 4.6, M.wood); }
    for (const s of [-1, 1]) { g.add(put(box(4.6, 0.07, 0.07, M.wood), 0, dy + 0.95, s * 2.3)); g.add(put(box(0.07, 0.07, 4.6, M.wood), s * 2.3, dy + 0.95, 0)); }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.7, 4), new THREE.MeshStandardMaterial({ map: this.tex.plank, color: 0xb59a6a, roughness: 0.95 })); roof.rotation.y = Math.PI / 4; roof.position.set(0, dy + 3.85, 0); roof.castShadow = true; g.add(roof);
    const table = box(1.7, 0.09, 0.9, M.wood); put(table, 0, dy + 0.78, 0); g.add(table); for (const [x, z] of [[-0.75, -0.35], [0.75, -0.35], [-0.75, 0.35], [0.75, 0.35]]) g.add(put(box(0.08, 0.76, 0.08, M.woodDark), x, dy + 0.38, z));
    for (const s of [-1, 1]) g.add(put(box(1.7, 0.07, 0.4, M.wood), 0, dy + 0.46, s * 0.85));
    this.game.collision.addBox({ cx, cz, hx: 0.9, hz: 0.5, id: 'hut-table' }); this.game.collision.addBox({ cx, cz: cz + 0.85, hx: 0.9, hz: 0.22, id: 'hut-bench' }); this.game.collision.addBox({ cx, cz: cz - 0.85, hx: 0.9, hz: 0.22, id: 'hut-bench' });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), M.glow(0xffd18a, 1.4)); lamp.position.set(0, dy + 2.6, 0); g.add(lamp); const ch = cyl(0.01, 0.01, 0.9, 4, M.iron); ch.position.set(0, dy + 3.1, 0); g.add(ch);
    g.add(put(box(0.5, 0.04, 0.35, M.paper), 0.45, dy + 0.84, 0.1, 0.4)); // a note left on the table
    this.hutDeckY = dy;
  }
  buildClearingDetails(rng) {
    const M = this.M, cx = 33, cz = -6; const gy = this.heightAt(cx, cz);
    const bench = new THREE.Group(); bench.position.set(cx + 1.2, gy, cz + 0.2); bench.rotation.y = -0.6; this.add(bench);
    bench.add(put(box(2.2, 0.28, 0.6, M.stone, 0.6), 0, 0.14, 0)); bench.add(put(box(2.2, 0.18, 0.7, M.stoneDark, 0.6), 0, 0.37, 0)); this.game.collision.addBox({ cx: cx + 1.2, cz: cz + 0.2, hx: 1.1, hz: 0.38, rot: -0.6, id: 'clearing-bench' });
    this.game.collision.addCircle({ x: 41, z: -12.5, r: 0.1 });
  }
  buildSpringAndLogs(rng) {
    const M = this.M; for (const [x, z, a] of [[-6, 40, 0.4], [22, 12, 1.1], [-35, -8, 2.2], [12, -22, 0.2], [-14, 52, 0.9], [30, 44, 2.6]]) { const gy = this.heightAt(x, z), logG = new THREE.CylinderGeometry(0.34, 0.4, 3.8, 9); logG.rotateZ(Math.PI / 2); const log = new THREE.Mesh(logG, M.bark); put(log, x, gy + 0.3, z, a); this.add(log); this.game.collision.addBox({ cx: x, cz: z, hx: 1.9, hz: 0.42, rot: a, id: 'log' }); }
  }
  // ---------- seeds
  _seedMesh() {
    const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe8f6b8, emissive: 0xa6e46c, emissiveIntensity: 1.5, roughness: 0.3 })); body.scale.set(1, 1.4, 1); g.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.8 })); cap.position.y = 0.12; g.add(cap); g.userData.body = body; return g;
  }
  _sprout() { const g = new THREE.Group(); const stem = new THREE.Mesh(tube([[0, 0, 0], [0.02, 0.12, 0], [0.05, 0.24, 0]], 0.012, 0.006, 5, 4), new THREE.MeshStandardMaterial({ color: 0x6fae4a, roughness: 0.8 })); g.add(stem); for (const s of [-1, 1]) { const l = new THREE.Mesh(lump(0.07, 1, 0.2, 2, s, [1.6, 0.35, 1]), new THREE.MeshStandardMaterial({ color: 0x8cd06a, roughness: 0.7 })); l.position.set(0.05 + s * 0.07, 0.24, 0); l.rotation.z = -s * 0.5; g.add(l); } return g; }
  buildSeeds() {
    const G = this.game, save = this.save, order = SEEDS.map(s => s.id); const prevFound = id => { const i = order.indexOf(id); return i <= 0 || save.has(order[i - 1]); };
    const rests = { 'seed-k': 0.3, 'seed-a': 0.55, 'seed-r': 0.0, 'seed-m': 0.55, 'seed-i': this.hutDeckY ? 0.88 : 0, 'seed-c': 0.28 };
    for (const s of SEEDS) {
      const [x, z] = SEED_POS[s.id]; let y; if (s.id === 'seed-i') y = this.hutDeckY + 0.88; else y = this.heightAt(x, z) + rests[s.id];
      const grp = new THREE.Group(); grp.position.set(x, y, z); this.add(grp); this.seedGroups[s.id] = grp;
      if (rests[s.id] > 0.2 && s.id !== 'seed-i' && s.id !== 'seed-m') { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.44, rests[s.id], 9), this.M.rock); st.position.y = -rests[s.id] / 2 - 0.0; st.castShadow = st.receiveShadow = true; st.userData.noOcclude = true; grp.add(st); }
      if (s.id === 'seed-m') { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.55, 10), this.M.stoneDark); st.position.y = -0.55 / 2; grp.add(st); }
      const seed = this._seedMesh(); seed.position.y = 0.18; grp.add(seed); const sprout = this._sprout(); sprout.position.y = -0.02; sprout.visible = false; grp.add(sprout);
      const sync = () => { const f = save.has(s.id); seed.visible = !f; sprout.visible = f; };
      sync(); this.disposer.add(G.events.on('discovery:found', sync)); this.updaters.push((dt, t) => { seed.position.y = 0.18 + Math.sin(t * 1.6 + x) * 0.025; seed.rotation.y += dt * 0.8; seed.userData.body.material.emissiveIntensity = 1.2 + 0.5 * Math.sin(t * 2 + z); });
      this.addDiscovery(s.id, { pos: new THREE.Vector3(x, y + 0.2, z), range: s.id === 'seed-r' ? 3.3 : 3.1, halo: 0xd4f5a0, haloSize: 1.0,
        requires: () => { if (s.id === 'seed-r') { if (!save.has('seed-a') || !save.has('seed-k')) return { ok: false, reason: LOCKED.seedOrder }; return this.rubble?.cleared ? { ok: true } : { ok: false, reason: LOCKED.seedRubble }; } return prevFound(s.id) ? { ok: true } : { ok: false, reason: LOCKED.seedOrder }; },
        onFound: () => { } });
    }
  }
  buildMoss() {
    const x = -45.8, z = -3.6, gy = this.heightAt(x, z), g = new THREE.Group(); g.position.set(x, gy, z); this.add(g); const rng = new Rng(3);
    const mats = new THREE.MeshStandardMaterial({ map: this.tex.leaf, color: 0xa8d870, roughness: 1 }); for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(lump(rng.range(0.22, 0.4), 1, 0.3, 2, i, [1.3, 0.35, 1.3]), mats); l.position.set(rng.range(-0.55, 0.55), 0.05, rng.range(-0.55, 0.55)); l.receiveShadow = true; g.add(l); }
    for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xffe9a0, emissiveIntensity: 0.4 })); f.position.set(rng.range(-0.5, 0.5), 0.2, rng.range(-0.5, 0.5)); g.add(f); }
    this.addDiscovery('optional-moss', { pos: new THREE.Vector3(x, gy + 0.2, z), range: 3.0, halo: 0xd8f5b0, haloSize: 0.8 });
  }
}
