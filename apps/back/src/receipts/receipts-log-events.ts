/**
 * Names of the log events of this module (the `event` field). Stable: Grafana
 * queries and dashboards filter on them, a rename breaks them silently.
 */
export const RECEIPTS_LOG_EVENTS = {
  /** `durationMs` (suppliers listed, AI call, checks), `supplierMatched` */
  readingSucceeded: 'receipt.reading.succeeded',
  /** a known failure (refused receipt, AI or Pennylane failure): the reason and its details */
  readingFailed: 'receipt.reading.failed',
  /** debug only: supplier and amounts are customers' financial data */
  readingContent: 'receipt.reading.content',
} as const;
