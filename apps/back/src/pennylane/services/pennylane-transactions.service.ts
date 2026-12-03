import type { PennylaneTransaction } from '../models/pennylane-transaction.js';
import { Injectable } from '@nestjs/common';
import { formatDay, parseDay, toCents } from '../../utils/index.js';
import { PennylaneClient } from '../pennylane.client.js';
import type { PennylaneTransactionBody } from '../models/pennylane-api.types.js';

/** The company's bank transactions, as Pennylane receives them from its banks. */
@Injectable()
export class PennylaneTransactionsService {
  constructor(private readonly pennylaneClient: PennylaneClient) {}

  /**
   * Every booked transaction from one day to another, both included
   * (calendar days at UTC midnight; 100 per request).
   */
  async listBetween(
    companyId: string,
    from: Date,
    to: Date,
  ): Promise<PennylaneTransaction[]> {
    const transactions =
      await this.pennylaneClient.listAll<PennylaneTransactionBody>(companyId, {
        path: '/transactions',
        query: {
          filter: [
            { field: 'date', operator: 'gteq', value: formatDay(from) },
            { field: 'date', operator: 'lteq', value: formatDay(to) },
          ],
        },
      });
    return transactions.map(toTransaction);
  }
}

function toTransaction(body: PennylaneTransactionBody): PennylaneTransaction {
  const date = parseDay(body.date);
  if (!date) throw new RangeError(`Not a day: ${JSON.stringify(body.date)}`);
  // amounts are decimal strings ("-12.34")
  const amountCents = toCents(Number(body.currency_amount));
  return {
    id: body.id,
    date,
    amountCents,
    currency: body.currency ?? 'EUR',
    label: body.label,
    // documented as nullable: then nothing says it is matched
    outstandingCents:
      body.outstanding_balance === null
        ? Math.abs(amountCents)
        : toCents(Number(body.outstanding_balance)),
  };
}
