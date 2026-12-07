import type { Ticket } from '../models/ticket.js';
import type {
  ManualMatchingCode,
  TicketStatus,
} from '../models/ticket-state.js';
import { FAILURE_CODE_TEXTS } from './failure-code-text.js';
import { formatDate, formatMoney } from './format.js';

/** The text a user sends to get their summary. */
export const SUMMARY_COMMAND = 'summary';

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
  const title = `📋 Since ${formatDate(since)}`;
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
    ? `${details.supplier.name} · ${formatMoney(details.totalCents, details.currency)} · ${formatDate(details.issuedOn)}`
    : `Receipt sent on ${formatDate(ticket.createdAt)}`;
  switch (state.status) {
    case 'MANUAL':
      return `${receipt}: ${manualMatchingReason(state.errorCode)}`;
    case 'PENDING_MATCH':
      return `${receipt} · due ${formatDate(state.invoiceDetails.dueOn)}`;
    case 'FAILED':
      return `${receipt}: ${FAILURE_CODE_TEXTS[state.errorCode]}`;
    default:
      return receipt;
  }
}

function manualMatchingReason(errorCode: ManualMatchingCode): string {
  return errorCode === 'TICKET_INVOICE_NOT_IN_PENNYLANE'
    ? 'its invoice is no longer in Pennylane (deleted or archived)'
    : 'no bank payment found by 10 days after its due date';
}
