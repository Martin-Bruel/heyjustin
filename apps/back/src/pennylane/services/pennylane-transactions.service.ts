import type { PennylaneTransaction } from '../models/pennylane-transaction.js';
import { Injectable } from '@nestjs/common';
import { PennylaneClient } from '../pennylane.client.js';
import type { PennylaneTransactionBody } from '../models/pennylane-api.types.js';

/** The company's bank transactions, as Pennylane receives them from its banks. */
@Injectable()
export class PennylaneTransactionsService {
  constructor(private readonly pennylaneClient: PennylaneClient) {}

  /** Every booked transaction of one day (100 per request). */
  async listOn(
    companyId: string,
    date: string,
  ): Promise<PennylaneTransaction[]> {
    const transactions =
      await this.pennylaneClient.listAll<PennylaneTransactionBody>(companyId, {
        path: '/transactions',
        query: { filter: [{ field: 'date', operator: 'eq', value: date }] },
      });
    return transactions.map(toTransaction);
  }
}

function toTransaction(body: PennylaneTransactionBody): PennylaneTransaction {
  const amountCents = centsOf(body.currency_amount);
  return {
    id: body.id,
    date: body.date,
    amountCents,
    currency: body.currency ?? 'EUR',
    label: body.label,
    // documented as nullable: then nothing says it is matched
    outstandingCents:
      body.outstanding_balance === null
        ? Math.abs(amountCents)
        : centsOf(body.outstanding_balance),
  };
}

/** "-12.34" → -1234; "12.0" → 1200. */
function centsOf(amount: string): number {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Not an amount: ${JSON.stringify(amount)}`);
  }
  return cents;
}
