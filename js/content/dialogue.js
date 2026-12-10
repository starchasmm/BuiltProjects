// Short UI voice lines: prompts, locked-reasons and toasts. (New wording; authored story text lives in original.js.)
export const PROMPTS = { seed: 'Take the memory', song: 'Listen closely', book: 'Open the book', page: 'Read the page', constellation: 'Study the stars', optional: 'Look closer', portal: 'Step through', exit: 'Return to the Sanctuary', letter: 'Read the letter', rubble: 'Move the fallen stone', telescope: 'Look through the telescope' };
export const LOCKED = {
  portalSealed: 'The way is sealed. Something earlier is still unfinished.',
  seedOrder: 'The memories unfold in order. An earlier one is still waiting.',
  rubble: 'Too heavy to shift just yet. Perhaps the first memories will help.',
  seedRubble: 'Something glimmers beneath the fallen stone.',
  sagittarius: 'Its stars are scattered. The other constellations may help them find their places.',
};
export const TOASTS = {
  rubbleMoved: 'The fallen stone has shifted.',
  sanctuaryRemembers: 'The Sanctuary remembers your progress.',
  saved: 'Progress saved',
  realmComplete: name => `${name} feels complete.`,
  portalSurfaced: 'Something new has surfaced in the Sanctuary.',
  alreadyFound: 'Already kept in your journal.',
  stuck: 'Back on solid ground.',
};
