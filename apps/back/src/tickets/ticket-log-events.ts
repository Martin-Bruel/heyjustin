/**
 * Names of the log events of this module (the `event` field). Stable: Grafana
 * queries and dashboards filter on them, a rename breaks them silently.
 */
export const TICKET_LOG_EVENTS = {
  /** a message without file: `reason` not_a_receipt, or pennylane_not_connected (a summary asked before the connection) */
  messageIgnored: 'ticket.message.ignored',
  /** a message not processed: `reason` several_files, unsupported_file (the user told why), awaiting_connection (another receipt waits for Pennylane: nothing sent) */
  messageRejected: 'ticket.message.rejected',
  duplicateDelivery: 'ticket.duplicate_delivery',
  created: 'ticket.created',
  /** every saved status change; `errorCode` when FAILED or MANUAL */
  statusChanged: 'ticket.status.changed',
  /** an unknown error while extracting: an incident */
  extractionFailed: 'ticket.extraction.failed',
  /** the "is typing…" indicator failed; the flow went on */
  processingNotShown: 'ticket.processing.not_shown',
  /** the FAILED reply could not be sent; the reaction still shows it */
  failureNotReported: 'ticket.failure.not_reported',
  validationRequested: 'ticket.validation.requested',
  /** the recap (or the preview) could not be sent: the ticket is FAILED (it could never be answered) */
  recapNotSent: 'ticket.recap.not_sent',
  /** reading again the receipt waiting for the connection failed: an incident (`error`) */
  readAgainFailed: 'ticket.read_again.failed',
  /** a reply to a rejected message (several files, unsupported type) could not be sent */
  replyNotSent: 'ticket.reply.not_sent',
  /** the summary asked by the user was sent (`ticketCount`: tickets told) */
  summarySent: 'ticket.summary.sent',
  /** the summary could not be sent: the next one covers the same period */
  summaryNotSent: 'ticket.summary.not_sent',
  /** a click on a recap that is not this user's, or already answered */
  clickIgnored: 'ticket.click.ignored',
  importSucceeded: 'ticket.import.succeeded',
  importFailed: 'ticket.import.failed',
  /** PENDING_MATCH → MATCHED by us (`transactionId`: which one, logged only) */
  matchSucceeded: 'ticket.match.succeeded',
  /** a company's matching run: tickets matched, and why the others wait */
  matchSummary: 'ticket.match.summary',
  /** a matching attempt failed (Pennylane down…): retried next run */
  matchFailed: 'ticket.match.failed',
  matchingRunDone: 'ticket.matching.run_done',
  matchingRunSkipped: 'ticket.matching.run_skipped',
  /** a company's matching is running already (the job and an import at once): skipped */
  matchSkipped: 'ticket.match.skipped',
  /** a reaction could not be shown; the status is saved */
  reactionNotUpdated: 'ticket.reaction.not_updated',
  reactionUpdated: 'ticket.reaction.updated',
} as const;
