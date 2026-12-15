/**
 * Names of the log events of this module (the `event` field). Stable: Grafana
 * queries and dashboards filter on them, a rename breaks them silently.
 */
export const RECEIPTS_LOG_EVENTS = {
  /** `durationMs` (suppliers listed, AI call, checks), `supplierMatched`, `pennylaneConnected` (false: read without the suppliers), `withNote` */
  readingSucceeded: 'receipt.reading.succeeded',
  /** a known failure (refused receipt, AI or Pennylane failure): `error`, with its code */
  readingFailed: 'receipt.reading.failed',
  /** debug only: supplier and amounts are customers' financial data */
  readingContent: 'receipt.reading.content',
} as const;
