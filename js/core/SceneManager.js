// Realms are imported lazily so a failure in one realm module is reported (and survivable) instead of killing boot.
const REGISTRY = {
  sanctuary: () => import('../realms/Sanctuary.js').then(m => m.Sanctuary),
  evergarden: () => import('../realms/Evergarden.js').then(m => m.Evergarden),
  lullaby: () => import('../realms/LullabyGarden.js').then(m => m.LullabyGarden),
  archives: () => import('../realms/AstralArchives.js').then(m => m.AstralArchives),
  observatory: () => import('../realms/Observatory.js').then(m => m.Observatory),
};

/** Owns the single active realm: builds it, disposes the previous one, wires collision/interaction/audio. */
export class SceneManager {
  constructor(game) { this.game = game; this.current = null; this.loading = false; }
  get id() { return this.current?.id ?? null; }
  async load(id, { progress = () => {} } = {}) {
    if (!REGISTRY[id]) throw new Error(`Unknown realm "${id}"`); if (this.loading) throw new Error('A realm is already loading'); this.loading = true; const g = this.game;
    try {
      const old = this.current; if (old) { try { old.onExit(); } catch (e) { console.warn(e); } old.dispose(); this.current = null; }
      g.interaction.clear(); g.collision.clear();
      let Cls; try { Cls = await REGISTRY[id](); } catch (e) { throw new Error(`Could not load the "${id}" module: ${e.message}`); }
      const realm = new Cls(g); this.current = realm;
      try { await realm.build(progress); } catch (e) { console.error(`[realm:${id}] build failed`, e); try { realm.dispose(); } catch { /* ignore */ } this.current = null; throw new Error(`Building "${id}" failed: ${e.message}`); }
      g.collision.setRealm(realm); g.player.setRealm(realm); g.interaction.occluders = [realm.occluders]; g.audio.setRealm(id);
      if (g.dev) g.runDiagnostics();
      return realm;
    } finally { this.loading = false; }
  }
}
