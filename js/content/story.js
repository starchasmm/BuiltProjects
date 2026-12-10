// Structural story data. All authored wording comes from original.js (the untouched legacy content file).
import { REALMS as LEGACY_REALMS, ORDER as LEGACY_ORDER, PORTALS as LEGACY_PORTALS, FINAL_LETTER } from './original.js';

export const ORDER = LEGACY_ORDER; // evergarden → lullaby → archives → observatory
export const REALM_META = Object.fromEntries(Object.entries(LEGACY_REALMS).map(([id, r]) => [id, { id, name: r.name, subtitle: r.subtitle }]));
export const PORTALS = LEGACY_PORTALS.map(p => ({ id: p.id, name: p.name, inscription: p.inscription, color: p.color }));
export { FINAL_LETTER };

export const FINAL_CARD = { eyebrow: 'A letter, kept until the end', title: 'For Cherry' }; // strings from the original final-letter modal
export const GUIDE = {
  sanctuary: 'The first path is waiting.', // original guide line
  default: 'Take your time. The world keeps its little details close.', // original guide line
};
export const CREDITS = [
  ['Etherea', 'A small world made one memory, one song, one page and one constellation at a time.'],
  ['Words, songs & story', 'Karmic'],
  ['Engine', 'Three.js r169 · WebGL 2 · Web Audio'],
  ['Typefaces', 'Playfair Display · DM Sans'],
  ['Music', 'Song links open on Spotify. No music files are bundled; ambient sound is synthesised in your browser.'],
];
