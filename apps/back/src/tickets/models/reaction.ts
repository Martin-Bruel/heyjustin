import type { TicketStatus } from './ticket-state.js';

/** Reaction put on the user's message to show the ticket progress. */
export type Reaction = 'IMPORTED' | 'FAILED' | 'DUPLICATE' | 'CANCELLED';

/**
 * Reaction to display for each status, `null` meaning no reaction.
 * Typed as an exhaustive record: adding a status without a reaction fails to compile.
 */
const REACTION_BY_STATUS = {
  // until the import, the conversation shows the progress: the processing
  // indicator while the AI reads, then the recap (decision 014)
  RECEIVED: null,
  // the preview, with the connection link
  AWAITING_CONNECTION: null,
  AWAITING_VALIDATION: null,
  IMPORTING: null,
  // in Pennylane: the bank matching is never shown by a reaction, it comes
  // days later, outside the channel's free window (decision 023)
  PENDING_MATCH: 'IMPORTED',
  MATCHED: 'IMPORTED',
  MANUAL: 'IMPORTED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  DUPLICATE: 'DUPLICATE',
} as const satisfies Record<TicketStatus, Reaction | null>;

export function reactionForStatus(status: TicketStatus): Reaction | null {
  return REACTION_BY_STATUS[status];
}
