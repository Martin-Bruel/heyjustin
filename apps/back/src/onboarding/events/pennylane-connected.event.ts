/** The name of the event: a company connected Pennylane from its link. */
export const PENNYLANE_CONNECTED = 'onboarding.pennylane_connected';

/**
 * A company saved its Pennylane token from the connection page (decision
 * 034): its receipts waiting for the connection can go on, through tickets.
 */
export class PennylaneConnectedEvent {
  constructor(readonly companyId: string) {}
}
