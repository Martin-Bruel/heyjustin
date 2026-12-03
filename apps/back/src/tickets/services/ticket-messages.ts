import { fromCents } from '../../utils/index.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import type { Reaction } from '../models/reaction.js';
import type {
  ManualMatchingIssue,
  TicketState,
} from '../models/ticket-state.js';

/**
 * How tickets show up in messages, the same on every channel.
 * User-facing text is in English; amounts and dates in the en-GB format
 * (day first, e.g. 01/11/2026 and €1,234.56).
 */

export const EMOJI_BY_REACTION: Record<Reaction, string> = {
  PENDING: '🕓',
  MATCHED: '✅',
  MANUAL: '⚠️',
  FAILED: '❌',
  DUPLICATE: '🔁',
  CANCELLED: '🚫',
};

export function formatOneReceiptPerMessage(fileCount: number): string {
  return `This message contains ${fileCount} files. Please send one receipt per message so I can process it.`;
}

/** The issue is one of our fixed failure texts: no customer data. */
export function formatProcessingFailure(issue: string): string {
  return `❌ I could not process this receipt: ${issue}. Please send it again.`;
}

/** Imported, but matched by hand: the user must not send it again. */
export function formatManualMatching(issue: ManualMatchingIssue): string {
  const why =
    issue === 'invoice_not_in_pennylane'
      ? 'its invoice is no longer in Pennylane (deleted or archived)'
      : 'I could not find its bank payment within 10 days';
  return `⚠️ This receipt needs your accountant: ${why}. It will be matched by hand in Pennylane, no need to send it again.`;
}

export function formatUnsupportedFile(): string {
  return 'I cannot read this file type. Please send the receipt as a photo (JPEG or PNG) or a PDF.';
}

/**
 * The recap once answered: the same text, followed by what became of the
 * ticket (it has no buttons any more). `null` while it awaits an answer.
 */
export function formatAnsweredRecap(state: TicketState): string | null {
  const outcomeLine = recapOutcomeLine(state);
  return outcomeLine && 'invoiceDetails' in state && state.invoiceDetails
    ? `${formatValidationRecap(state.invoiceDetails)}\n\n${outcomeLine}`
    : null;
}

function recapOutcomeLine(state: TicketState): string | null {
  switch (state.status) {
    case 'IMPORTING':
      return '⏳ Importing into Pennylane…';
    case 'PENDING_MATCH':
    case 'MATCHED':
    case 'MANUAL':
      return '📥 Imported into Pennylane.';
    case 'CANCELLED':
      return '🚫 Cancelled.';
    case 'FAILED':
      return `❌ Not imported: ${state.issue}. Please send the receipt again.`;
    default:
      return null;
  }
}

export function formatValidationRecap(invoiceDetails: InvoiceDetails): string {
  const moneyFormat = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: invoiceDetails.currency,
  });
  // calendar dates, stored at UTC midnight
  const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' });
  const { issuedOn, dueOn } = invoiceDetails;

  return [
    '🧾 New receipt',
    `Supplier: ${supplierLine(invoiceDetails)}`,
    `Date: ${dateFormat.format(issuedOn)}`,
    // an invoice paid later: the bank matching waits until then
    ...(dueOn.getTime() > issuedOn.getTime()
      ? [`Due: ${dateFormat.format(dueOn)}`]
      : []),
    `Total (incl. VAT): ${moneyFormat.format(fromCents(invoiceDetails.totalCents))}`,
    `${vatLabel(invoiceDetails.vatRateBasisPoints)}: ${moneyFormat.format(fromCents(invoiceDetails.vatCents))}`,
  ].join('\n');
}

/** The supplier the invoice will go to: an existing one, or a new one. */
function supplierLine({ supplier }: InvoiceDetails): string {
  return supplier.pennylaneId
    ? `${supplier.name} (existing in Pennylane)`
    : `${supplier.name} (new in Pennylane)`;
}

const percentFormat = new Intl.NumberFormat('en-GB', {
  style: 'percent',
  maximumFractionDigits: 2,
});

/** `VAT (20%)`, or `VAT` when the receipt prints no rate. */
function vatLabel(rateBasisPoints: number | null): string {
  return rateBasisPoints === null
    ? 'VAT'
    : `VAT (${percentFormat.format(rateBasisPoints / 10_000)})`;
}
