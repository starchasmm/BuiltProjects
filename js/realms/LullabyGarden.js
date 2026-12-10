import * as THREE from 'three';
import { Realm, tick } from './Realm.js';
import { TerrainField } from '../environment/Terrain.js';
import { fbm2, smoothstep, TAU, Rng } from '../utils/MathUtils.js';
import { paint, merge, xform, lump, tube } from '../utils/GeometryUtils.js';
import { plantTrees, plantGrass, plantFlowers, plantBushes, plantRocks, plantWaterEdge, scatter } from '../environment/Vegetation.js';
import { box, cyl, put } from '../environment/EnvironmentAssets.js';
import { SONGS } from '../content/original.js';

const L = 0.1;
const POS = { 'song-first-bloom': [-9.5, 40.5], 'song-familiar-melody': [9.5, 27.5], 'song-quiet-hours': [-18.2, 17.2], 'song-little-reminders': [-30.5, -6.8], 'song-somewhere-between': [22, 8], 'song-present': [-4.5, -26] };

/** Lullaby Garden — warm golden-hour dream garden. Blossoms, ponds, fireflies and six musical keepsakes. */
export class LullabyGarden extends Realm {
  constructor(game) { super(game, 'lullaby'); this.walkRadius = 68; this.walkHalf = 80; this.chimes = []; this.bobbers = []; }
  get spawn() { return { x: 0, z: 52, yaw: 0 }; }
  surfaceAt(x, z) { return this.onDeck(x, z) ? 'wood' : this.field.pathMask(x, z) > 0.45 ? 'dirt' : 'grass'; }
  async build(progress) {
    const rng = this.rng, G = this.game; progress(0.05, 'Letting the light turn golden…');
    this.setupSky({ top: 0x5a6fb8, mid: 0xc79bb0, horizon: 0xffc99a, ground: 0xc9a58e, sunDir: [0.5, 0.2, -0.62], sunColor: 0xffb870, cloud: 0.5, cloudColor: 0xffe2c8, cloudShade: 0xb08aa8, cloudSpeed: 0.002, haze: 1.5, sunSize: 1.3 },
      { sunIntensity: 3.0, sunColor: 0xffb774, skyColor: 0xd7b4d0, groundColor: 0x7a6a4a, hemiIntensity: 0.9, fillColor: 0xa28ac8, fillIntensity: 0.5, fog: 0xf0c8a8, fogDensity: 0.0046, envIntensity: 0.7, shadowRange: 46 });
    G.renderer.setLook({ exposure: 1.0, sat: 1.1, contrast: 1.06, lift: [1.02, 0.97, 1.08], gain: [1.12, 1.0, 0.86], vignette: 0.34, bloom: 0.34 });
    const base = (x, z) => 2.4 * fbm2(x * 0.016, z * 0.016, 4) + 0.9 * fbm2(x * 0.06 + 3, z * 0.06, 2) + 1.0 + smoothstep(20, -60, z) * 2.2;
    const flat = (x, z, r, blend, h) => ({ x, z, r, blend, h: h ?? base(x, z) });
    const trails = { main: [[0, 57], [-3, 46], [-8, 37], [-3, 29], [6, 25], [14, 17], [17, 6], [14, -6], [6, -16], [-4, -19], [-4.5, -25]], arch: [[-3, 29], [-10, 24], [-18, 18]], pavilion: [[17, 6], [22, 8]], nook: [[-4, -19], [-14, -14], [-24, -9], [-30.5, -7]] };
    const field = new TerrainField({ seed: 8, size: 330, base, paths: Object.values(trails), pathWidth: 2.7, waterLevel: L, waterDepth: 1.6, waterDepthRamp: 2.0, bank: 6,
      waters: [{ x: 5, z: 0, r: 6.2, sx: 1.25 }, { x: -22, z: -22, r: 4 }],
      flats: [flat(0, 58, 6, 8), flat(22, 8, 5, 6), flat(-18, 17, 4, 6), flat(-30.5, -7, 5, 7), flat(-4.5, -26, 5, 6), flat(5, 0, 8, 9, L + 0.5), flat(-22, -22, 5, 8, L + 0.5), flat(-9.5, 40, 3, 5), flat(9.5, 27.5, 3, 5)], bowl: { r0: 70, r1: 200, h: 50 } });
    const free = [[0, 57, 8], [22, 8, 8], [-18, 17, 7], [-30.5, -7, 8], [-4.5, -26, 8], [-9.5, 40.5, 4], [9.5, 27.5, 4], [5, 0, 9], [-22, -22, 6]];
    const clear = (x, z) => { for (const [a, b, r] of free) if (Math.hypot(x - a, z - b) < r) return false; return true; };
    const land = (x, z, s = 0.24) => field.slope(x, z) < s && field.pathMask(x, z) < 0.07 && field.waterSdf(x, z) > 2.6;
    const place = []; const pk = [0xfff0f4, 0xffd9e6, 0xffc4d8];
    for (const p of scatter({ rng, count: Math.round(130 * this.q.trees), r: 80, minDist: 6.2, accept: (x, z) => clear(x, z) && land(x, z) ? 1 : 0 })) { const t = rng.chance(0.55) ? 'blossom' : rng.chance(0.5) ? 'oak' : 'birch'; place.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), type: t, scale: t === 'blossom' ? rng.range(1.0, 1.5) : undefined }); }
    place.push({ x: -29, z: -9.5, y: field.height(-29, -9.5), type: 'blossom', scale: 1.5, rot: 0.6 }, { x: -12, z: 41.5, y: field.height(-12, 41.5), type: 'blossom', scale: 1.3 }, { x: -20, z: 15, y: field.height(-20, 15), type: 'blossom', scale: 1.25 });
    for (const p of scatter({ rng, count: Math.round(90 * this.q.trees), r: 140, minDist: 8, accept: (x, z) => { const r = Math.hypot(x, z); return r > 70 && r < 130 ? 1 : 0; } })) place.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), type: rng.chance(0.4) ? 'blossom' : 'oak', scale: rng.range(1.2, 2) });
    const ao = place.map(p => ({ x: p.x, z: p.z, r: ({ oak: 4, birch: 2.4, blossom: 4 })[p.type] * (p.scale ?? 1), strength: 0.26 }));
    await tick(); progress(0.2, 'Shaping gentle hills…');
    this.setupTerrain(field, { palette: { grassA: 0x7aa64a, grassB: 0xa8b852, dry: 0xc4ae60, deep: 0x4a7a40, dirt: 0xd2b08a, rock: 0xcdbfb4, wet: 0x607a4a }, aoSpots: ao, backdrop: { colors: [0xa89ab8, 0x9488ac, 0x8076a0], height: 150, radius: 520, fogColor: 0xf0c8a8, snow: false } });
    await tick(); progress(0.34, 'Planting blossoms…');
    const forest = plantTrees({ parent: this.root, textures: this.tex, quality: this.q, placements: place, seed: 33, variants: 3 }); G.collision.addCircles(forest.colliders.filter(c => Math.hypot(c.x, c.z) < 70));
    const rocks = []; for (const p of scatter({ rng, count: 36, r: 66, minDist: 6, accept: (x, z) => clear(x, z) && land(x, z, 0.3) ? 1 : 0 })) rocks.push({ x: p.x, z: p.z, y: field.height(p.x, p.z), scale: rng.range(0.4, 1.0) });
    const rk = plantRocks({ parent: this.root, textures: this.tex, rng, placements: rocks, tintColor: 0xf0e0e0 }); G.collision.addCircles(rk.colliders);
    const bushP = scatter({ rng, count: Math.round(90 * this.q.trees), r: 70, minDist: 3.6, accept: (x, z) => clear(x, z) && land(x, z, 0.3) ? 1 : 0 }).map(p => ({ x: p.x, z: p.z, y: field.height(p.x, p.z), scale: rng.range(0.8, 1.5) }));
    for (let a = 0; a < TAU; a += 0.4) { if (Math.abs(a - 0.5) < 0.6) continue; const x = -30.5 + Math.cos(a) * 8.5, z = -7 + Math.sin(a) * 8.5; if (field.waterSdf(x, z) > 1 && field.pathMask(x, z) < 0.3) bushP.push({ x, z, y: field.height(x, z), scale: rng.range(1.3, 1.9) }); }
    plantBushes({ parent: this.root, textures: this.tex, quality: this.q, rng, placements: bushP, palette: [0xb8d890, 0xc8e0a0, 0xd8e8b0] });
    progress(0.5, 'Sowing a lot of flowers…');
    const P = (x, z, r, count, kind, colors) => ({ x, z, r, count, kind, colors }); const PK = [0xff9ec0, 0xffc4d8, 0xffffff], LV = [0xb89cf0, 0xd8c4ff, 0xf0e4ff], YL = [0xffd86a, 0xffeaa0], PE = [0xff9a78, 0xffc2a0];
    const patches = [P(-22, 44, 12, 280, 'daisy', PK), P(18, 40, 12, 260, 'bell', LV), P(26, 22, 9, 200, 'daisy', YL), P(-2, 8, 7, 180, 'spike', LV), P(-12, -22, 11, 260, 'bell', PE), P(14, -22, 9, 220, 'daisy', PK), P(-34, 8, 9, 200, 'spike', PK), P(30, -6, 10, 200, 'daisy', LV), P(-8, 56, 8, 140, 'daisy', PK), P(-30.5, -7, 6, 160, 'bell', LV), P(-18, 17, 5, 120, 'daisy', PK), P(22, 8, 5, 120, 'spike', LV), P(-4.5, -26, 6, 170, 'daisy', YL)];
    for (let i = 0; i < 30; i++) { const pts = trails.main, p = pts[Math.floor(rng.next() * pts.length)]; patches.push(P(p[0] + rng.range(-4, 4), p[1] + rng.range(-3, 3), 3, 70, rng.pick(['daisy', 'bell', 'spike']), rng.pick([PK, LV, YL, PE]))); }
    plantFlowers({ parent: this.root, field, rng, quality: this.q, patches, accept: (x, z) => field.pathMask(x, z) < 0.15 && field.waterSdf(x, z) > 1.2 && field.slope(x, z) < 0.3 && Math.hypot(x, z) < 72 });
    plantGrass({ parent: this.root, field, rng, quality: this.q, extent: 72, count: 70000, colorA: 0xa9c46c, colorB: 0xe4d278, density: (x, z) => (field.waterSdf(x, z) < 0.5 || field.slope(x, z) > 0.34 ? 0 : (1 - field.pathMask(x, z)) * 0.9) });
    plantWaterEdge({ parent: this.root, field, rng, quality: this.q, center: [-8, -10], extent: 40, reeds: 140, pads: 70, padColor: 0x6aa062 });
    this.setupWater({ shallow: 0x9fd8d0, deep: 0x3a6a8a, extent: 80, strength: 0.8, sunColor: 0xffc080 });
    await tick(); progress(0.68, 'Hanging lanterns and chimes…');
    this.buildPavilion(); this.buildArch(); this.buildNook(rng); this.buildPond(rng); this.buildPicnic();
    this.addGateway({ x: 0, z: 58.5, yaw: Math.PI, color: 0xb49bd7 }); this.buildSongs();
    this.addParticles({ count: 170, box: [60, 7, 60], size: 0.1, color: 0xffe9a0, color2: 0xffc87a, drift: [2, 1, 2], speed: 0.35, flicker: 0.85, opacity: 1, minY: 0.4, seed: 5 });
    this.addParticles({ count: 150, box: [50, 9, 50], size: 0.06, color: 0xfff0d0, drift: [1.4, 0.7, 1.4], speed: 0.2, opacity: 0.5, minY: 0.4, seed: 2 });
    this.addParticles({ count: 90, box: [44, 13, 44], size: 0.15, color: 0xffc2d6, color2: 0xfff0f4, drift: [2.5, 0.4, 2.5], speed: 0.6, fall: 0.4, opacity: 0.9, additive: false, minY: 0, shape: 'petal', seed: 7 });
    const sh = this.addShafts(); [[-16, 30], [10, 12], [-26, 0], [6, -22], [20, 34]].forEach(([x, z], i) => sh.add({ from: [x - 16, 14, z + 22], to: [x, 0, z], width: 6, color: 0xffcf90, intensity: 0.09, seed: i * 1.3 }));
    this.updaters.push((dt, t) => { for (const [c, i] of this.chimes) { c.rotation.z = Math.sin(t * 1.4 + i) * 0.08; c.rotation.x = Math.cos(t * 1.1 + i) * 0.06; } for (const b of this.bobbers) { b.m.position.y = L + 0.04 + Math.sin(t * 1.2 + b.p) * 0.012; b.m.rotation.y += dt * 0.1; } });
    progress(1, 'Ready');
  }
  buildPavilion() {
    const M = this.M, cx = 22, cz = 8, gy = this.heightAt(cx, cz), dy = gy + 0.2, g = new THREE.Group(); g.position.set(cx, 0, cz); this.add(g);
    const floor = cyl(3.2, 3.3, 0.3, 8, M.wood, 0.6); floor.position.y = dy - 0.15; g.add(floor); this.addDeck({ cx, cz, hx: 2.7, hz: 2.7, y: dy });
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8, x = Math.cos(a) * 3.0, z = Math.sin(a) * 3.0; const p = cyl(0.1, 0.12, 3.2, 7, M.woodDark); put(p, x, dy + 1.6, z); g.add(p); this.game.collision.addCircle({ x: cx + x, z: cz + z, r: 0.16 }); }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.9, 8), new THREE.MeshStandardMaterial({ map: this.tex.plank, color: 0xc9a0a0, roughness: 0.9 })); roof.position.y = dy + 4.1; roof.castShadow = true; g.add(roof);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 20), M.brass); ring.rotation.x = Math.PI / 2; ring.position.y = dy + 3.2; g.add(ring);
    const bar = cyl(0.02, 0.02, 1.0, 4, M.iron); bar.rotation.z = Math.PI / 2; bar.position.set(0, dy + 3.55, 0); g.add(bar);
    this.chimeY = dy + 2.4; this.chimePos = [cx, cz]; const grp = new THREE.Group(); grp.position.set(0, dy + 3.2, 0); g.add(grp);
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, len = 0.5 + (i % 4) * 0.16, s = new THREE.Group(); s.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42); const t = cyl(0.016, 0.016, len, 6, M.brass); t.position.y = -len / 2 - 0.15; s.add(t); const st = cyl(0.004, 0.004, 0.15, 4, M.iron); st.position.y = -0.07; s.add(st); grp.add(s); this.chimes.push([s, i]); }
    const cl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.brass); cl.position.y = -0.55; grp.add(cl);
    g.add(put(box(2.6, 0.07, 0.5, M.wood), 0, dy + 0.46, 2.0)); this.game.collision.addBox({ cx, cz: cz + 2.0, hx: 1.3, hz: 0.25 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8, b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.glow(0xffd8a0, 1.4)); b.position.set(Math.cos(a) * 3.1, dy + 3.0, Math.sin(a) * 3.1); g.add(b); }
  }
  buildArch() {
    const M = this.M, cx = -18, cz = 17, gy = this.heightAt(cx, cz), g = new THREE.Group(); g.position.set(cx, gy, cz); g.rotation.y = 0.5; this.add(g);
    for (const s of [-1, 1]) { const p = cyl(0.1, 0.13, 2.8, 8, M.woodDark); put(p, s * 1.7, 1.4, -0.9); g.add(p); const q = cyl(0.1, 0.13, 2.8, 8, M.woodDark); put(q, s * 1.7, 1.4, 0.9); g.add(q); this.game.collision.addCircle({ x: cx + Math.cos(0.5) * s * 1.7 + Math.sin(0.5) * -0.9, z: cz - Math.sin(0.5) * s * 1.7 + Math.cos(0.5) * -0.9, r: 0.18 }); this.game.collision.addCircle({ x: cx + Math.cos(0.5) * s * 1.7 + Math.sin(0.5) * 0.9, z: cz - Math.sin(0.5) * s * 1.7 + Math.cos(0.5) * 0.9, r: 0.18 }); }
    for (const z of [-0.9, 0.9]) { const top = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 6, 24, Math.PI), M.woodDark); top.position.set(0, 2.8, z); g.add(top); }
    const rng = new Rng(9), parts = []; for (let i = 0; i < 70; i++) { const a = rng.range(0.1, Math.PI - 0.1), z = rng.range(-1, 1), hang = rng.range(0.3, 1.1); const l = lump(rng.range(0.09, 0.16), 1, 0.3, 2, i, [1, 1.9, 1]); xform(l, [Math.cos(a) * 1.7, 2.8 + Math.sin(a) * 1.7 - hang * 0.5, z]); paint(l, [0xc8a8ff, 0xb08ce8, 0xe0ccff][i % 3], 0.1, i); parts.push(l); }
    const wist = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ map: this.tex.leafPink, color: 0xc8b0ff, vertexColors: true, roughness: 0.8 })); wist.castShadow = true; g.add(wist);
    const bench = box(2.0, 0.08, 0.55, M.wood); put(bench, 0, 0.5, 0); g.add(bench); g.add(put(box(2.0, 0.5, 0.06, M.wood), 0, 0.85, -0.28)); for (const s of [-0.85, 0.85]) g.add(put(box(0.08, 0.5, 0.5, M.woodDark), s, 0.25, 0));
    this.game.collision.addBox({ cx, cz, hx: 1.05, hz: 0.32, rot: 0.5, id: 'arch-bench' }); this.archBenchTop = [cx, gy + 0.54, cz];
  }
  buildNook(rng) {
    const M = this.M, cx = -30.5, cz = -7, gy = this.heightAt(cx, cz);
    // string lights between two posts
    for (const [x, z] of [[-34.5, -3], [-26.8, -3.4], [-27, -11], [-34.6, -11.2]]) { const gy2 = this.heightAt(x, z); const p = cyl(0.05, 0.07, 3.2, 6, M.woodDark); put(p, x, gy2 + 1.6, z); this.add(p); this.game.collision.addCircle({ x, z, r: 0.1 }); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), M.glow(0xffd890, 2.2), 56), m4 = new THREE.Matrix4(); let n = 0; const seg = (a, b) => { for (let i = 0; i < 14; i++) { const t = i / 13, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = this.heightAt(a[0], a[1]) + 3.1 - Math.sin(t * Math.PI) * 0.55; m4.makeTranslation(x, y, z); bulbs.setMatrixAt(n++, m4); } };
    seg([-34.5, -3], [-26.8, -3.4]); seg([-26.8, -3.4], [-27, -11]); seg([-27, -11], [-34.6, -11.2]); seg([-34.6, -11.2], [-34.5, -3]); bulbs.count = n; this.add(bulbs);
    const bg = new THREE.Group(); bg.position.set(cx + 2.2, gy, cz + 2.4); bg.rotation.y = 2.4; this.add(bg); bg.add(put(box(2.0, 0.08, 0.5, M.wood), 0, 0.46, 0)); for (const s of [-0.85, 0.85]) bg.add(put(box(0.08, 0.46, 0.45, M.woodDark), s, 0.23, 0)); this.game.collision.addBox({ cx: cx + 2.2, cz: cz + 2.4, hx: 1.0, hz: 0.28, rot: 2.4 });
  }
  buildPond(rng) {
    const M = this.M, mat = new THREE.MeshStandardMaterial({ color: 0xffe3a0, emissive: 0xffb860, emissiveIntensity: 1.6, roughness: 0.5 });
    for (let i = 0; i < 9; i++) { const a = rng.range(0, TAU), d = rng.range(1.5, 4.5), x = 5 + Math.cos(a) * d * 1.2, z = Math.sin(a) * d; if (this.field.depthAt(x, z) < 0.3) continue; const m = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 10), mat); m.position.set(x, L + 0.04, z); this.add(m); this.bobbers.push({ m, p: i }); }
    // stepping stones along the pond edge (decorative)
    const stones = []; for (let i = 0; i < 6; i++) stones.push({ x: -1 + i * 0.9, z: 7.2 + Math.sin(i) * 0.3, y: L + 0.05, scale: 0.35, collide: false, sink: -0.2 });
    plantRocks({ parent: this.root, textures: this.tex, rng, placements: stones, mossy: true });
  }
  buildPicnic() {
    const M = this.M, x = -4.5, z = -26, gy = this.heightAt(x, z), g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = 0.3; this.add(g);
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.04, 2.8), new THREE.MeshStandardMaterial({ map: this.checker(), roughness: 1 })); blanket.position.y = 0.03; blanket.receiveShadow = true; g.add(blanket);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.3, 12), new THREE.MeshStandardMaterial({ map: this.tex.plank, color: 0xe2b88a, roughness: 1 })); basket.position.set(-1.0, 0.18, 0.7); basket.castShadow = true; g.add(basket); const h = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 16, Math.PI), M.woodDark); h.position.set(-1.0, 0.33, 0.7); g.add(h);
    for (const [px, pz, c] of [[0.9, 1.0, 0xf4a8b8], [-1.2, -0.7, 0xb8a4ec]]) { const cu = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 1 })); cu.scale.set(1, 0.4, 1); cu.position.set(px, 0.16, pz); cu.castShadow = true; g.add(cu); }
    this.picnicBase = [x, gy, z];
  }
  checker() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#f5e4d2' : '#e9a6b4'; x.fillRect(i * 16, j * 16, 16, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); this.disposer.add(t); return t; }
  // ---------- the six song keepsakes
  buildSongs() {
    const M = this.M, G = this.game; const mk = (id, builder, pos, y, opts = {}) => { const [x, z] = pos; const g = new THREE.Group(); g.position.set(x, y, z); this.add(g); builder(g); this.addDiscovery(id, { pos: new THREE.Vector3(x, y + (opts.lift ?? 0.4), z), range: opts.range ?? 3.2, halo: opts.halo ?? 0xffe0a8, haloSize: opts.size ?? 1.0, ...(opts.rest ?? {}) }); return g; };
    const gy = p => this.heightAt(p[0], p[1]);
    // 1 — The First Bloom: a luminous flower in a ring of stones
    const bp = POS['song-first-bloom']; mk('song-first-bloom', g => {
      const stem = new THREE.Mesh(tube([[0, 0, 0], [0.05, 0.4, 0], [0, 0.85, 0]], 0.025, 0.015, 6, 6), new THREE.MeshStandardMaterial({ color: 0x6faa50, roughness: 0.7 })); g.add(stem);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, p = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff0f6, emissive: 0xff9ac0, emissiveIntensity: 0.9, roughness: 0.4 })); p.scale.set(0.45, 0.14, 1.35); p.position.set(Math.cos(a) * 0.17, 0.9, Math.sin(a) * 0.17); p.rotation.y = -a; p.rotation.z = -0.5; g.add(p); }
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), M.glow(0xffd070, 2)); c.position.y = 0.92; g.add(c); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15), M.rock); s.position.set(Math.cos(a) * 0.7, 0.05, Math.sin(a) * 0.7); s.scale.set(1, 0.6, 1); g.add(s); } this.game.collision.addCircle({ x: bp[0], z: bp[1], r: 0.9, kind: 'bloom-ring' }); }, bp, gy(bp), { lift: 0.8, size: 1.3, halo: 0xffb8d0 });
    // 2 — A Familiar Melody: a music box on a flat stone
    const mp = POS['song-familiar-melody']; mk('song-familiar-melody', g => {
      const st = cyl(0.55, 0.65, 0.5, 10, M.stone); st.position.y = 0.25; g.add(st); const b = box(0.46, 0.2, 0.32, M.wood); b.position.y = 0.6; g.add(b); const lid = box(0.46, 0.03, 0.32, M.woodDark); lid.position.set(0, 0.8, -0.16); lid.rotation.x = -1.2; lid.position.y = 0.82; g.add(lid);
      const dancer = new THREE.Group(); dancer.position.y = 0.72; const body = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), M.glow(0xffc0d8, 0.5)); body.position.y = 0.07; dancer.add(body); const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.cloth); head.position.y = 0.17; dancer.add(head); g.add(dancer); this.updaters.push((dt) => (dancer.rotation.y += dt * 1.2));
      const key = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12), M.brass); key.position.set(0.26, 0.6, 0); key.rotation.y = Math.PI / 2; g.add(key); this.game.collision.addCircle({ x: mp[0], z: mp[1], r: 0.65 }); }, mp, gy(mp), { lift: 1.0 });
    // 3 — The Quiet Hours: a lantern on the bench under the wisteria
    const [ax, ay, az] = this.archBenchTop; mk('song-quiet-hours', g => {
      const base = box(0.3, 0.04, 0.3, M.iron); g.add(base); for (const [x, z] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) { const p = box(0.02, 0.3, 0.02, M.iron); p.position.set(x, 0.17, z); g.add(p); }
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), M.glow(0xffd48a, 1.8)); gl.position.y = 0.17; g.add(gl); const top = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.12, 4), M.iron); top.position.y = 0.36; top.rotation.y = Math.PI / 4; g.add(top); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 10), M.iron); ring.position.y = 0.46; g.add(ring);
      const pl = new THREE.PointLight(0xffc880, 3, 7, 1.8); pl.position.y = 0.2; g.add(pl); }, [ax - 0.45, az + 0.0], ay, { lift: 0.25, halo: 0xffd8a0, range: 3.4 });
    // 4 — Little Reminders: a ukulele resting against the cherry tree in the hidden nook
    const up = POS['song-little-reminders']; mk('song-little-reminders', g => {
      const wood = new THREE.MeshStandardMaterial({ color: 0xc98a4c, roughness: 0.5 }); const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), wood); body.scale.set(1, 1.05, 0.28); body.position.y = 0.25; g.add(body); const body2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), wood); body2.scale.set(1, 0.95, 0.28); body2.position.y = 0.55; g.add(body2);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), new THREE.MeshBasicMaterial({ color: 0x1a0f08 })); hole.position.set(0, 0.34, 0.065); g.add(hole); const neck = box(0.07, 0.55, 0.03, M.woodDark); neck.position.y = 0.95; g.add(neck); const head = box(0.1, 0.16, 0.035, M.woodDark); head.position.y = 1.3; g.add(head);
      for (const s of [-0.012, -0.004, 0.004, 0.012]) { const st = box(0.002, 1.0, 0.002, M.cloth); st.position.set(s, 0.78, 0.045); g.add(st); } g.rotation.set(-0.22, 0.6, 0.18); }, up, gy(up), { lift: 0.7, range: 3.4, halo: 0xffd8a8 });
    // 5 — Somewhere Between: wind chimes (hanging in the pavilion)
    mk('song-somewhere-between', g => { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.glow(0xfff0c0, 2.2)); gl.position.y = 0; g.add(gl); }, this.chimePos, this.chimeY, { lift: 0, range: 3.8, halo: 0xfff0c0, size: 1.2 });
    // 6 — A Song for the Present: a gramophone on the picnic blanket
    const gp = [this.picnicBase[0] + 0.2, this.picnicBase[2] - 0.2]; mk('song-present', g => {
      const base = box(0.55, 0.28, 0.5, M.wood); base.position.y = 0.14; g.add(base); const disc = cyl(0.22, 0.22, 0.02, 20, M.iron); disc.position.y = 0.3; g.add(disc); this.updaters.push((dt) => (disc.rotation.y += dt * 0.6));
      const arm = tube([[0.2, 0.32, 0], [0.1, 0.38, 0], [-0.05, 0.31, 0.05]], 0.012, 0.01, 5, 5); const am = new THREE.Mesh(arm, M.brass); g.add(am);
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.04, 0.55, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8a64a, metalness: 0.8, roughness: 0.28, side: THREE.DoubleSide })); horn.position.set(-0.05, 0.62, -0.05); horn.rotation.z = 0.35; g.add(horn); this.game.collision.addBox({ cx: gp[0], cz: gp[1], hx: 0.3, hz: 0.28, id: 'gramophone' }); }, gp, this.picnicBase[1] + 0.07, { lift: 0.65, range: 3.4, halo: 0xffe0a0 });
  }
}
