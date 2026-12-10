import { SEEDS, SONGS, BOOKS, PAGES, CONSTELLATIONS, OPTIONAL } from './original.js';

const songBody = s => `${s.track}${s.artist ? ' — ' + s.artist : ''}\n\n${s.note}`;
const opt = id => OPTIONAL.find(o => o.id === id);

/**
 * Every discovery in the game. IDs are the original IDs (so old saves migrate cleanly).
 * `required` discoveries must all be found to complete their realm.
 */
export const DISCOVERIES = [
  ...SEEDS.map((s, i) => ({ id: s.id, realm: 'evergarden', kind: 'seed', order: i, category: 'Memory Seeds', title: s.title, journalTitle: s.title, letter: s.letter, eyebrow: `Memory seed · ${s.letter}`, body: s.poem.join('\n'), required: true })),
  { id: 'optional-moss', realm: 'evergarden', kind: 'optional', order: 0, category: 'Quiet Details', title: opt('optional-moss').title, journalTitle: opt('optional-moss').title, eyebrow: 'A quiet detail', body: opt('optional-moss').body, required: false },
  ...SONGS.map((s, i) => ({ id: s.id, realm: 'lullaby', kind: 'song', order: i, category: 'Songs', title: s.title, journalTitle: s.title, eyebrow: 'A song flower', body: songBody(s), track: s.track, artist: s.artist, spotify: s.spotify, required: true })),
  ...BOOKS.map((b, i) => ({ id: b.id, realm: 'archives', kind: 'book', order: i, category: 'Books', title: b.title, journalTitle: b.title, eyebrow: `Astral Archives · Volume ${i + 1}`, body: b.body, required: true })),
  ...PAGES.map((body, i) => ({ id: `page-${i + 1}`, realm: 'archives', kind: 'page', order: i, category: 'Torn Pages', title: 'A thought, carefully kept', journalTitle: `Torn page ${i + 1}`, eyebrow: 'A page from somewhere', body, required: true })),
  { id: 'optional-desk', realm: 'archives', kind: 'optional', order: 0, category: 'Quiet Details', title: opt('optional-desk').title, journalTitle: opt('optional-desk').title, eyebrow: 'An overlooked corner', body: opt('optional-desk').body, required: false },
  ...CONSTELLATIONS.map((c, i) => ({ id: c.id, realm: 'observatory', kind: 'constellation', order: i, category: 'Constellations', title: c.name, journalTitle: c.name, eyebrow: 'A constellation', body: c.body, gated: !!c.gated, required: true })),
  { id: 'optional-star', realm: 'observatory', kind: 'optional', order: 0, category: 'Quiet Details', title: opt('optional-star').title, journalTitle: opt('optional-star').title, eyebrow: 'A small surprise', body: opt('optional-star').body, required: false },
  // The telescope text is the original (unsaved) telescope passage; the journal now records having looked through it.
  { id: 'optional-telescope', realm: 'observatory', kind: 'optional', order: 1, category: 'Quiet Details', title: 'The quiet sky', journalTitle: 'The quiet sky', eyebrow: 'A view beyond the observatory', body: 'The stars do not hurry toward one another. They keep their own distances, and still they make a constellation.', required: false },
];
export const BY_ID = Object.fromEntries(DISCOVERIES.map(d => [d.id, d]));
export const ALL_IDS = new Set(DISCOVERIES.map(d => d.id));
export const forRealm = realm => DISCOVERIES.filter(d => d.realm === realm);
export const requiredFor = realm => DISCOVERIES.filter(d => d.realm === realm && d.required);
