/** 2D (XZ) static collision: circles + oriented boxes in a spatial hash, plus walkability supplied by the active realm. */
export class CollisionSystem {
  constructor() { this.cell = 6; this.clear(); }
  clear() { this.items = []; this.grid = new Map(); this.realm = null; this._stamp = 0; }
  setRealm(r) { this.realm = r; }
  _cells(minX, minZ, maxX, maxZ, fn) { const c = this.cell; for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++) for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) fn(`${i},${j}`); }
  _insert(c) { this.items.push(c); this._cells(c.minX, c.minZ, c.maxX, c.maxZ, k => { (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(c); }); return c; }
  addCircle({ x, z, r, id = null, kind = 'circle' }) { return this._insert({ t: 0, x, z, r, id, kind, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, stamp: 0 }); }
  addCircles(list) { for (const c of list) this.addCircle(c); }
  addBox({ cx, cz, hx, hz, rot = 0, id = null, kind = 'box' }) { const co = Math.cos(rot), si = Math.sin(rot), ex = Math.abs(co) * hx + Math.abs(si) * hz, ez = Math.abs(si) * hx + Math.abs(co) * hz; return this._insert({ t: 1, cx, cz, hx, hz, rot, co, si, id, kind, minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, stamp: 0 }); }
  remove(c) { if (!c) return; c.dead = true; this.items = this.items.filter(i => i !== c); this._cells(c.minX, c.minZ, c.maxX, c.maxZ, k => { const l = this.grid.get(k); if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); } }); }
  _near(x, z, r, fn) { const stamp = ++this._stamp; this._cells(x - r, z - r, x + r, z + r, k => { const l = this.grid.get(k); if (l) for (const c of l) { if (c.stamp === stamp || c.dead) continue; c.stamp = stamp; fn(c); } }); }
  /** Push (p.x,p.z) out of every collider (radius pr). Returns true if moved. */
  resolve(p, pr = 0.4) {
    let moved = false;
    for (let it = 0; it < 3; it++) { let any = false;
      this._near(p.x, p.z, pr + 1, c => {
        if (c.t === 0) { const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, rr = c.r + pr; if (d2 < rr * rr) { const d = Math.sqrt(d2) || 1e-4; const k = (rr - d) / d; p.x += (dx || 1e-3) * k; p.z += dz * k; any = true; } }
        else { const dx = p.x - c.cx, dz = p.z - c.cz, lx = dx * c.co - dz * c.si, lz = dx * c.si + dz * c.co; const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz)); let ox = lx - qx, oz = lz - qz; const d = Math.hypot(ox, oz);
          if (d < pr) { let px, pz; if (d > 1e-5) { px = ox / d * (pr - d); pz = oz / d * (pr - d); } else { const ax = c.hx - Math.abs(lx), az = c.hz - Math.abs(lz); if (ax < az) { px = Math.sign(lx || 1) * (ax + pr); pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * (az + pr); } }
            p.x += px * c.co + pz * c.si; p.z += -px * c.si + pz * c.co; any = true; } } });
      if (!any) break; moved = true; }
    return moved;
  }
  overlaps(x, z, pr = 0.4) { let hit = false; this._near(x, z, pr + 1, c => { if (hit) return; if (c.t === 0) { hit = (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pr) ** 2 - 1e-4; } else { const dx = x - c.cx, dz = z - c.cz, lx = dx * c.co - dz * c.si, lz = dx * c.si + dz * c.co; hit = Math.hypot(lx - Math.max(-c.hx, Math.min(c.hx, lx)), lz - Math.max(-c.hz, Math.min(c.hz, lz))) < pr - 1e-4; } }); return hit; }
  /** Inside a collider's footprint (no radius) — used by diagnostics for buried anchors. */
  inside(x, z) { return this.overlaps(x, z, 0.001); }
  isWalkable(x, z, pr = 0.4) { return (!this.realm || this.realm.isWalkable(x, z)) && !this.overlaps(x, z, pr); }
  nearestFree(x, z, pr = 0.4) { if (this.isWalkable(x, z, pr)) return [x, z]; for (let r = 0.5; r < 40; r += 0.5) for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2, nx = x + Math.cos(t) * r, nz = z + Math.sin(t) * r; if (this.isWalkable(nx, nz, pr)) return [nx, nz]; } return null; }
  /** Flood-fill walkable cells from (sx,sz). Returns a sampler telling which world points are reachable. */
  reachable(sx, sz, { half = 120, step = 0.7, pr = 0.4 } = {}) {
    const n = Math.ceil((half * 2) / step), idx = (i, j) => j * n + i, seen = new Uint8Array(n * n), toW = i => -half + (i + 0.5) * step, toI = v => Math.floor((v + half) / step);
    const start = this.nearestFree(sx, sz, pr); if (!start) return null; const stack = [[toI(start[0]), toI(start[1])]]; seen[idx(stack[0][0], stack[0][1])] = 1; let count = 0;
    const maxStep = this.realm?.maxStep ?? 0.62;
    while (stack.length) { const [i, j] = stack.pop(); count++; const x = toW(i), z = toW(j), h = this.realm?.heightAt ? this.realm.heightAt(x, z) : 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue; if (seen[idx(ni, nj)]) continue; const nx = toW(ni), nz = toW(nj);
        if (!this.isWalkable(nx, nz, pr)) continue; const nh = this.realm?.heightAt ? this.realm.heightAt(nx, nz) : 0; if (Math.abs(nh - h) > maxStep * step * 1.6 + 0.01 && nh > h) continue; seen[idx(ni, nj)] = 1; stack.push([ni, nj]); } }
    return { count, step, half, has: (x, z) => { const i = toI(x), j = toI(z); return i >= 0 && j >= 0 && i < n && j < n && !!seen[idx(i, j)]; }, cells: () => { const out = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (seen[idx(i, j)]) out.push([toW(i), toW(j)]); return out; } };
  }
}
