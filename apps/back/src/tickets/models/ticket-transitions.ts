import type { TicketStateOf, TicketStatus } from './ticket-state.js';

/**
 * The ticket state machine: for each transition (named after the `Ticket`
 * method that runs it), the statuses it may start from.
 *
 * Single source of truth for the lifecycle. To allow a new path, add a status
 * here: the matching `Ticket` method then receives the wider state type and
 * TypeScript points at what it must now handle.
 *
 *   RECEIVED ──recordInvoiceDetails──▶ AWAITING_VALIDATION ──startImport──▶ IMPORTING ──recordPennylaneImport──▶ PENDING_MATCH
 *     │  ▲                                │                                   │                                   │
 *     │  └─restartReading─┐               ├──cancel──▶ CANCELLED              │                                   ├──matchTransaction──▶ MATCHED
 *     ├──awaitConnection──▶ AWAITING_CONNECTION                               │                                   └──requireManualMatching──▶ MANUAL
 *     ├──markAsDuplicate──▶ DUPLICATE      │                                   │
 *     └──fail──▶ FAILED ◀─────────────────┴───────────────────────────────────┘ (fail, also from AWAITING_CONNECTION)
 */
export const TICKET_TRANSITIONS = {
  recordInvoiceDetails: ['RECEIVED'],
  awaitConnection: ['RECEIVED'],
  restartReading: ['AWAITING_CONNECTION'],
  markAsDuplicate: ['RECEIVED'],
  startImport: ['AWAITING_VALIDATION'],
  recordPennylaneImport: ['IMPORTING'],
  cancel: ['AWAITING_VALIDATION'],
  matchTransaction: ['PENDING_MATCH'],
  requireManualMatching: ['PENDING_MATCH'],
  fail: ['RECEIVED', 'AWAITING_CONNECTION', 'AWAITING_VALIDATION', 'IMPORTING'],
} as const satisfies Record<string, readonly TicketStatus[]>;

export type TicketTransition = keyof typeof TICKET_TRANSITIONS;

/** The state a ticket can be in when transition `T` starts. */
export type TicketStateBefore<T extends TicketTransition> = TicketStateOf<
  (typeof TICKET_TRANSITIONS)[T][number]
>;

export function statusesAllowedFor(
  transition: TicketTransition,
): readonly TicketStatus[] {
  return TICKET_TRANSITIONS[transition];
}
