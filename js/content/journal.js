import { REALM_META, ORDER } from './story.js';
import { DISCOVERIES } from './discoveries.js';

/** Journal structure: one chapter per realm, each split into categories. */
export const JOURNAL_CHAPTERS = ORDER.map(id => {
  const items = DISCOVERIES.filter(d => d.realm === id);
  const cats = []; for (const d of items) { let c = cats.find(c => c.name === d.category); if (!c) cats.push(c = { name: d.category, items: [] }); c.items.push(d); }
  return { id, name: REALM_META[id].name, subtitle: REALM_META[id].subtitle, categories: cats };
});
