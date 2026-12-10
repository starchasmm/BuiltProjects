export const REALMS = {
  sanctuary: { name: "Sanctuary", subtitle: "A place between beginnings and becoming", origin: [0, 0], spawn: [0, 2, 19], radius: 24, color: 0x1a2938 },
  evergarden: { name: "Evergarden", subtitle: "Where the first memories took root", origin: [100, 100], spawn: [0, 2, 24], radius: 42, color: 0x17291f },
  lullaby: { name: "Lullaby Garden", subtitle: "Where little moments become melodies", origin: [-100, 100], spawn: [0, 2, 22], radius: 34, color: 0x241d35 },
  archives: { name: "Astral Archives", subtitle: "A quiet catalogue of things left unsaid", origin: [100, -100], spawn: [0, 2, 22], radius: 28, color: 0x29243a },
  observatory: { name: "Observatory of Oddities", subtitle: "Somewhere beneath the same sky", origin: [-100, -100], spawn: [0, 2, 22], radius: 30, color: 0x111d32 }
};
export const ORDER = ["evergarden", "lullaby", "archives", "observatory"];
export const PORTALS = [
  { id: "evergarden", name: "Evergarden", inscription: "Where the first memories took root.", pos: [12, 0, 12], color: 0x8dbb87 },
  { id: "lullaby", name: "Lullaby Garden", inscription: "Where little moments become melodies.", pos: [12, 0, -12], color: 0xb49bd7 },
  { id: "archives", name: "Astral Archives", inscription: "A quiet catalogue of things left unsaid.", pos: [-12, 0, -12], color: 0xd6b77e },
  { id: "observatory", name: "Observatory of Oddities", inscription: "Somewhere beneath the same sky.", pos: [-12, 0, 12], color: 0x83b8d9 }
];
export const SEEDS = [
  { id: "seed-k", letter: "K", title: "The Beginning", poem: ["It began without a grand announcement,", "just a moment that stayed a little longer,", "a name becoming familiar,", "and an ordinary day becoming something more."] },
  { id: "seed-a", letter: "A", title: "The Teasing", poem: ["Somewhere between the jokes and the laughter,", "the little exchanges found their rhythm,", "and even the smallest tease", "became something I quietly looked forward to."] },
  { id: "seed-r", letter: "R", title: "The Realization", poem: ["I noticed the quiet details first,", "the warmth tucked into ordinary moments,", "and how a passing greeting could linger", "long after the conversation ended."] },
  { id: "seed-m", letter: "M", title: "The Confession", poem: ["There was no perfect moment to choose,", "only a truth that felt worth saying,", "offered gently, without expectation,", "and with room for whatever came next."] },
  { id: "seed-i", letter: "I", title: "The Little Moments", poem: ["A check-in, a greeting, a shared silence,", "small things that asked for no audience,", "yet somehow became the memories", "I found myself keeping closest."] },
  { id: "seed-c", letter: "C", title: "The Present", poem: ["I do not need to know every next chapter,", "or hurry the story into an ending,", "for now, it is enough to appreciate", "the little world that exists today."] }
];
export const SONGS = [
  { id: "song-first-bloom", title: "The First Bloom", track: "Enchanted (Taylor’s Version)", artist: "Taylor Swift", spotify: "3sW3oSbzsfecv9XoUdGs7h", note: "A beginning that felt brighter than expected." },
  { id: "song-familiar-melody", title: "A Familiar Melody", track: "Glue Song", artist: "beabadoobee", spotify: "0tMMPZEt6Gyrl9FI8zSicm", note: "The comfort of a melody that slowly becomes familiar." },
  { id: "song-quiet-hours", title: "The Quiet Hours", track: "Tahanan", artist: "Adie", spotify: "5CUQnKjA6nlteCnxMKsjIu", note: "A softer place to rest between busy days." },
  { id: "song-little-reminders", title: "Little Reminders", track: "Daydreamin’", artist: "", spotify: "2CcQDI2IDhHbmBIFup58JE", note: "The small things that find their way back into thought." },
  { id: "song-somewhere-between", title: "Somewhere Between", track: "Captivated", artist: "IV of Spades", spotify: "39SQ0CjIineoa2mbiJpZdk", note: "Somewhere between friendship, wonder, and possibility." },
  { id: "song-present", title: "A Song for the Present", track: "Na Para Bang", artist: "Mariah Deborah", spotify: "5U3UOiWDos9P2NWV7xTNwJ", note: "A song for appreciating what is here, right now." }
];
export const BOOKS = [
  { id: "book-beginnings", title: "On the Smallest Beginnings", body: "Some stories do not begin with a declaration. They begin with a greeting, a shared joke, or a conversation that becomes part of the day." },
  { id: "book-oddities", title: "A Catalogue of Little Oddities", body: "There is something lovely about people who do not sand away their edges. Their peculiarities are not flaws to solve; they are part of what makes them unmistakably themselves." },
  { id: "book-genuine", title: "The Art of Being Genuine", body: "A person can make an impression without trying to. Sometimes sincerity is simply the decision to be comfortably, imperfectly oneself." },
  { id: "book-thought", title: "A Thought, Carefully Kept", body: "Some feelings are worth handling gently. They can be honest without becoming demands, and meaningful without requiring an immediate answer." },
  { id: "book-chapter", title: "An Unfinished Chapter", body: "Not every page needs its ending written in advance. There is room to be present, to learn, and to let the next page arrive in its own time." }
];
export const PAGES = [
  "I like the way small conversations become something I look forward to.",
  "I like her genuine, unfiltered little oddities.",
  "I like how a passing greeting can brighten an otherwise ordinary day.",
  "I like that the little moments matter just as much as the memorable ones.",
  "I like her. Simply, sincerely, and without needing to turn that feeling into a demand.",
  "I do not know what the next page holds, and I do not need to rush it."
];
export const CONSTELLATIONS = [
  { id: "constellation-orion", name: "Orion", body: "A hunter traced in distant light." },
  { id: "constellation-ursa", name: "Ursa Major", body: "A familiar shape that has guided countless eyes." },
  { id: "constellation-lyra", name: "Lyra", body: "A small instrument carrying an immense story." },
  { id: "constellation-cassiopeia", name: "Cassiopeia", body: "A crown written across the dark." },
  { id: "constellation-cygnus", name: "Cygnus", body: "A swan crossing the quiet river of stars." },
  { id: "constellation-sagittarius", name: "Sagittarius", body: "Two stars beneath the same sign, each with a path of their own. Their light can share the same sky without either having to chase the other.", gated: true }
];
export const OPTIONAL = [
  { id: "optional-moss", title: "A Patient Patch of Moss", body: "Even the smallest things find a way to grow." },
  { id: "optional-desk", title: "The Unoccupied Desk", body: "A place for thoughts that have not found their words yet." },
  { id: "optional-star", title: "A Fallen Star", body: "Some light finds its way closer than expected." }
];
export const FINAL_LETTER = `Cherry,

If you have made it this far, then you have seen every little corner of Etherea.

I made this world one memory, one song, one page, and one constellation at a time. Each place carries a little piece of what I wanted to say: that I appreciate your kindness, your humor, and the way you can make ordinary moments memorable.

I do not expect anything from you in return. I simply wanted to make something with care, something that could bring you a little happiness and give you a place to remember.

Thank you for being yourself, and for inspiring me to create this little world.

Happy Birthday, Cherry! May you have a wonderful day today and going forward.

If you're done going through this world, tell me. I have something to tell you in private.

With warm wishes,
Karmic`;
