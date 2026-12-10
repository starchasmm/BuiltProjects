// Safe disposal of three.js resources. Shared (cached) resources are flagged with userData.shared = true and skipped.
export function disposeMaterial(m) {
  if (!m || m.userData?.shared) return;
  for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData?.shared) v.dispose(); }
  if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v && v.isTexture && !v.userData?.shared) v.dispose(); }
  m.dispose();
}
export function disposeObject(root) {
  if (!root) return;
  root.traverse(o => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(disposeMaterial);
    if (o.isInstancedMesh) o.dispose();
    if (o.isLight && o.shadow?.map) o.shadow.map.dispose();
  });
  root.removeFromParent?.();
}
/** Collects disposables (render targets, textures, callbacks) for later cleanup. */
export class Disposer {
  constructor() { this.items = []; }
  add(x) { this.items.push(x); return x; }
  disposeAll() { for (const it of this.items) { try { typeof it === 'function' ? it() : it.dispose?.(); } catch (e) { console.warn('[dispose]', e); } } this.items.length = 0; }
}
