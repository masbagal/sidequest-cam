export type VibeTag =
  | "everyday"
  | "food"
  | "party"
  | "battle"
  | "dramatic"
  | "oddities"
  | "classics";

export interface Phrase {
  id: string;
  text: string;
  vibe: VibeTag;
}

export const VIBE_LABELS: Record<VibeTag, string> = {
  everyday: "Everyday",
  food: "Food",
  party: "Party",
  battle: "Battle",
  dramatic: "Dramatic",
  oddities: "Oddities",
  classics: "Classics",
};

/**
 * Curated starter deck for Cutscene cartridge.
 * Edit or prune freely after handpicking from phrase-deck.md.
 */
export const PHRASES: readonly Phrase[] = [
  // Everyday / Save Point
  { id: "ev-1", vibe: "everyday", text: "Save point reached." },
  { id: "ev-2", vibe: "everyday", text: "Nothing happened." },
  {
    id: "ev-3",
    vibe: "everyday",
    text: "Progress saved. Nothing was resolved.",
  },
  { id: "ev-4", vibe: "everyday", text: "Nothing seems out of place." },
  {
    id: "ev-5",
    vibe: "everyday",
    text: "There is nothing else to check here.",
  },
  {
    id: "ev-6",
    vibe: "everyday",
    text: "No one is looking for you right now.",
  },
  { id: "ev-7", vibe: "everyday", text: "Time moves a little slower here." },
  { id: "ev-8", vibe: "everyday", text: "The air feels different here." },

  // Food & Drink
  { id: "fd-1", vibe: "food", text: "You rested here. HP fully restored." },
  { id: "fd-2", vibe: "food", text: "Drowsiness was cured." },
  { id: "fd-3", vibe: "food", text: "You obtained a small, expensive treat." },
  { id: "fd-4", vibe: "food", text: "You ate it without hesitation." },
  { id: "fd-5", vibe: "food", text: "HP restored. Productivity unchanged." },
  { id: "fd-6", vibe: "food", text: "You found a rare item." },
  {
    id: "fd-7",
    vibe: "food",
    text: "Half of this is poisoned. You accept your fate.",
  },

  // Friends / Party
  { id: "pt-1", vibe: "party", text: "The party stopped to look at a dog." },
  { id: "pt-2", vibe: "party", text: "Everyone pretended to know the way." },
  { id: "pt-3", vibe: "party", text: "Your party has no clear objective." },
  { id: "pt-4", vibe: "party", text: "Party formation is completely wrong." },
  { id: "pt-5", vibe: "party", text: "The party is debating the next move." },
  { id: "pt-6", vibe: "party", text: "A new companion joined the party." },
  {
    id: "pt-7",
    vibe: "party",
    text: "The party spent an hour saying goodbye.",
  },

  // Mid-Battle / Encounter
  { id: "bt-1", vibe: "battle", text: "You tried to run. Couldn't escape." },
  { id: "bt-2", vibe: "battle", text: "The enemy is observing you." },
  { id: "bt-3", vibe: "battle", text: "A long battle begins." },
  { id: "bt-4", vibe: "battle", text: "It's your turn. You have no plan." },
  { id: "bt-5", vibe: "battle", text: "You called for backup. Nobody came." },
  { id: "bt-6", vibe: "battle", text: "You tried to act normal. It missed." },
  { id: "bt-7", vibe: "battle", text: "Your wallet took heavy damage." },
  { id: "bt-8", vibe: "battle", text: "You skipped your turn." },

  // Dramatic / Ominous
  { id: "dr-1", vibe: "dramatic", text: "Are you sure you want to proceed?" },
  { id: "dr-2", vibe: "dramatic", text: "The music suddenly stopped." },
  { id: "dr-3", vibe: "dramatic", text: "This cannot be undone." },
  { id: "dr-4", vibe: "dramatic", text: "You cannot run from this." },
  {
    id: "dr-5",
    vibe: "dramatic",
    text: "Something important is about to happen.",
  },
  { id: "dr-6", vibe: "dramatic", text: "You chose to ignore the warning." },

  // Portraits, Pets & Oddities
  {
    id: "od-1",
    vibe: "oddities",
    text: "You looked in the mirror. Still you.",
  },
  {
    id: "od-2",
    vibe: "oddities",
    text: "Memory corrupted. Keeping it anyway.",
  },
  {
    id: "od-3",
    vibe: "oddities",
    text: "It refuses to acknowledge your presence.",
  },
  { id: "od-4", vibe: "oddities", text: "A small creature is judging you." },

  // Iconic Classic Callbacks
  { id: "cl-1", vibe: "classics", text: "A wild monster appeared!" },
  { id: "cl-2", vibe: "classics", text: "It hurt itself in its confusion!" },
  { id: "cl-3", vibe: "classics", text: "It's super effective!" },
  {
    id: "cl-4",
    vibe: "classics",
    text: "It's dangerous to go alone! Take this.",
  },
  { id: "cl-5", vibe: "classics", text: 'Say "fuzzy pickles."' },
  {
    id: "cl-6",
    vibe: "classics",
    text: "HP restored! But you're still hungry.",
  },
  { id: "cl-7", vibe: "classics", text: "But the future refused to change." },
  { id: "cl-8", vibe: "classics", text: "It's a secret to everybody." },
];

export function getPhrasesByVibe(vibe?: VibeTag): readonly Phrase[] {
  if (!vibe) return PHRASES;
  return PHRASES.filter((phrase) => phrase.vibe === vibe);
}

export function getRandomPhrase(excludeId?: string, vibe?: VibeTag): Phrase {
  const pool = getPhrasesByVibe(vibe);
  const candidates =
    pool.length > 1 && excludeId
      ? pool.filter((p) => p.id !== excludeId)
      : pool;
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index] ?? PHRASES[0];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Fisher-Yates shuffle bag: walks through every phrase in random order with zero repeats
 * until the full deck is exhausted, then reshuffles without immediately repeating the last line.
 */
export function createPhraseDeck(pool: readonly Phrase[] = PHRASES): {
  next: (excludeId?: string) => Phrase;
} {
  let bag: Phrase[] = [];

  return {
    next(excludeId?: string): Phrase {
      if (pool.length === 0) return PHRASES[0];
      if (bag.length === 0) {
        bag = shuffleArray(pool);
        // Prevent the first item of the fresh bag from matching the just-shown phrase
        if (bag.length > 1 && excludeId && bag[bag.length - 1].id === excludeId) {
          const swapIdx = Math.floor(Math.random() * (bag.length - 1));
          const lastIdx = bag.length - 1;
          [bag[swapIdx], bag[lastIdx]] = [bag[lastIdx], bag[swapIdx]];
        }
      }
      return bag.pop() ?? pool[0];
    },
  };
}
