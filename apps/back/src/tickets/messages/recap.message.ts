import type { InvoiceDetails } from '../models/invoice-details.js';
import { formatDate, formatMoney, formatPercent } from './format.js';
import { SUMMARY_COMMAND } from './summary.message.js';

/** The recap of what was read, sent for validation with its buttons. */
export function formatValidationRecap(invoiceDetails: InvoiceDetails): string {
  const { issuedOn, dueOn, currency } = invoiceDetails;

  return [
    '🧾 New receipt',
    `Supplier: ${supplierLine(invoiceDetails)}`,
    `Date: ${formatDate(issuedOn)}`,
    // an invoice paid later: the bank matching waits until then
    ...(dueOn > issuedOn ? [`Due: ${formatDate(dueOn)}`] : []),
    `Total (incl. VAT): ${formatMoney(invoiceDetails.totalCents, currency)}`,
    `${vatLabel(invoiceDetails.vatRateBasisPoints)}: ${formatMoney(invoiceDetails.vatCents, currency)}`,
    // nothing is sent after the recap: what follows is told on demand
    // (decision 023)
    '',
    `Send "${SUMMARY_COMMAND}" anytime to see what became of your receipts.`,
  ].join('\n');
}

/** The supplier the invoice will go to: an existing one, or a new one. */
function supplierLine({ supplier }: InvoiceDetails): string {
  return supplier.pennylaneId
    ? `${supplier.name} (existing in Pennylane)`
    : `${supplier.name} (new in Pennylane)`;
}

/** `VAT (20%)`, or `VAT` when the receipt prints no rate. */
function vatLabel(rateBasisPoints: number | null): string {
  return rateBasisPoints === null
    ? 'VAT'
    : `VAT (${formatPercent(rateBasisPoints)})`;
}
