import type { Reaction } from '../models/reaction.js';

/** The emoji put on the user's message for each reaction. */
export const EMOJI_BY_REACTION: Record<Reaction, string> = {
  IMPORTED: '📥',
  FAILED: '❌',
  DUPLICATE: '🔁',
  CANCELLED: '🚫',
};
