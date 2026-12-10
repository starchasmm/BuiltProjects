import { ORDER, REALM_META } from '../content/story.js';
import { requiredFor } from '../content/discoveries.js';
import { TOASTS } from '../content/dialogue.js';

/** Portal knowledge, realm completion and the final reveal. */
export class ProgressionSystem {
  constructor(game) { this.game = game; }
  get save() { return this.game.save; }
  /** A portal's name/inscription is shown when it's first, or the previous realm is complete. */
  isKnown(realm) { const i = ORDER.indexOf(realm); return i === 0 || (i > 0 && this.save.done(ORDER[i - 1])); }
  isUnlocked(realm) { return this.isKnown(realm); }
  isComplete(realm) { return this.save.done(realm); }
  get allComplete() { return ORDER.every(r => this.save.done(r)); }
  progress(realm) { const req = requiredFor(realm), f = req.filter(d => this.save.has(d.id)).length; return { found: f, total: req.length, done: f === req.length }; }
  total() { const all = ORDER.flatMap(r => requiredFor(r)); return { found: all.filter(d => this.save.has(d.id)).length, total: all.length }; }
  check(realm) {
    if (!ORDER.includes(realm) || this.save.done(realm)) return false;
    if (this.progress(realm).done && this.save.complete(realm)) { this.game.events.emit('realm:complete', realm); this.game.ui.queueNotice(TOASTS.realmComplete(REALM_META[realm].name)); return true; }
    return false;
  }
  /** Re-evaluate everything (e.g. after loading an old save). */
  recheckAll() { for (const r of ORDER) this.check(r); }
  /** True when the player should see the Sanctuary "new portal" reveal. */
  pendingReveal() { return ORDER.slice(1).filter(r => this.isKnown(r) && !this.save.hasFlag(`portal-seen-${r}`)); }
}
