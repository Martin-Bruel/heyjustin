/**
 * A one-time link to the page where a company connects Pennylane, valid
 * until 23 hours after the receipt it came with (decision 034). Its code is
 * not kept: only the link holds it.
 */
export type ConnectionLink = {
  readonly id: string;
  readonly companyId: string;
  readonly expiresAt: Date;
  /** when a token was saved through it, `null` until then */
  readonly usedAt: Date | null;
};
