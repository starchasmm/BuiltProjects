import { BY_ID } from '../content/discoveries.js';

/** Single entry point for finding things: validates id, prevents duplicates, saves, notifies journal/progression. */
export class DiscoverySystem {
  constructor(game) { this.game = game; }
  isFound(id) { return this.game.save.has(id); }
  /** Registers (once) and shows the story card. Re-reading an already-kept discovery never duplicates it. */
  discover(id, opts = {}) {
    const d = BY_ID[id]; if (!d) { console.error('[discovery] unknown id', id); return null; }
    const isNew = this.game.save.add(id);
    if (isNew) { this.game.events.emit('discovery:found', d); this.game.audio?.discovery?.(d.kind); this.game.progression.check(d.realm); }
    if (!opts.silent) this.game.ui.showCard(d, { isNew });
    return { discovery: d, isNew };
  }
  countFor(realm) { const all = Object.values(BY_ID).filter(d => d.realm === realm && d.required); return { found: all.filter(d => this.isFound(d.id)).length, total: all.length }; }
}
