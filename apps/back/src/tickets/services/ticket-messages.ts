import { fromCents } from '../../utils/index.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import type { Reaction } from '../models/reaction.js';
import type { Ticket } from '../models/ticket.js';
import type {
  ManualMatchingIssue,
  TicketStatus,
} from '../models/ticket-state.js';

/**
 * How tickets show up in messages, the same on every channel.
 * User-facing text is in English; amounts and dates in the en-GB format
 * (day first, e.g. 01/11/2026 and €1,234.56).
 */

/** The text a user sends to get their summary. */
export const SUMMARY_COMMAND = 'summary';

/** Calendar dates are stored at UTC midnight: shown as such. */
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' });

const formatMoney = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(
    fromCents(cents),
  );

export const EMOJI_BY_REACTION: Record<Reaction, string> = {
  IMPORTED: '📥',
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

export function formatUnsupportedFile(): string {
  return 'I cannot read this file type. Please send the receipt as a photo (JPEG or PNG) or a PDF.';
}

export function formatValidationRecap(invoiceDetails: InvoiceDetails): string {
  const { issuedOn, dueOn, currency } = invoiceDetails;

  return [
    '🧾 New receipt',
    `Supplier: ${supplierLine(invoiceDetails)}`,
    `Date: ${dateFormat.format(issuedOn)}`,
    // an invoice paid later: the bank matching waits until then
    ...(dueOn > issuedOn ? [`Due: ${dateFormat.format(dueOn)}`] : []),
    `Total (incl. VAT): ${formatMoney(invoiceDetails.totalCents, currency)}`,
    `${vatLabel(invoiceDetails.vatRateBasisPoints)}: ${formatMoney(invoiceDetails.vatCents, currency)}`,
    // nothing is sent after the recap: what follows is told on demand
    // (decision 023)
    '',
    `Send "${SUMMARY_COMMAND}" anytime to see what became of your receipts.`,
  ].join('\n');
}

/** The groups of a summary, in this order; other statuses are not shown. */
const SUMMARY_GROUPS: { status: TicketStatus; title: string }[] = [
  { status: 'MATCHED', title: '✅ Matched with a bank payment' },
  { status: 'MANUAL', title: '⚠️ To be matched by your accountant' },
  {
    status: 'PENDING_MATCH',
    title: '📥 In Pennylane, waiting for the payment',
  },
  { status: 'FAILED', title: '❌ Not imported, please send them again' },
  { status: 'AWAITING_VALIDATION', title: '⏳ Waiting for your validation' },
];
/** Lines per group: the message stays under Discord's 2,000 characters. */
const MAX_LINES_PER_GROUP = 5;

/**
 * What became of the user's tickets changed `since`, by group. Cancelled
 * and duplicate tickets are left out: the user did it, or knows.
 */
export function formatSummary(tickets: Ticket[], since: Date): string {
  const title = `📋 Since ${dateFormat.format(since)}`;
  const sections = SUMMARY_GROUPS.flatMap(({ status, title: groupTitle }) => {
    const group = tickets.filter((ticket) => ticket.status === status);
    if (group.length === 0) return [];
    const lines = group.slice(0, MAX_LINES_PER_GROUP).map(summaryLine);
    if (group.length > MAX_LINES_PER_GROUP) {
      lines.push(`… and ${group.length - MAX_LINES_PER_GROUP} more`);
    }
    return [
      `${groupTitle} (${group.length})\n${lines.map((line) => `• ${line}`).join('\n')}`,
    ];
  });
  return sections.length === 0
    ? `${title}: nothing new.`
    : [title, ...sections].join('\n\n');
}

/** `easyJet · €161.70 · 20/11/2026`, then what the user needs to know. */
function summaryLine(ticket: Ticket): string {
  const { state } = ticket;
  const details = ticket.invoiceDetails;
  // a ticket that failed before the reading has nothing read
  const receipt = details
    ? `${details.supplier.name} · ${formatMoney(details.totalCents, details.currency)} · ${dateFormat.format(details.issuedOn)}`
    : `Receipt sent on ${dateFormat.format(ticket.createdAt)}`;
  switch (state.status) {
    case 'MANUAL':
      return `${receipt}: ${manualMatchingReason(state.issue)}`;
    case 'PENDING_MATCH':
      return `${receipt} · due ${dateFormat.format(state.invoiceDetails.dueOn)}`;
    case 'FAILED':
      // one of our fixed texts: no customer data
      return `${receipt}: ${state.issue}`;
    default:
      return receipt;
  }
}

function manualMatchingReason(issue: ManualMatchingIssue): string {
  return issue === 'invoice_not_in_pennylane'
    ? 'its invoice is no longer in Pennylane (deleted or archived)'
    : 'no bank payment found by 10 days after its due date';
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
