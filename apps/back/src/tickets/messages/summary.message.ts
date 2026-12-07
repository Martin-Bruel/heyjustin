import {
  type Language,
  lines,
  type Localized,
  VALUE_FORMAT_BY_LANGUAGE,
} from '../../i18n/index.js';
import type { Ticket } from '../models/ticket.js';
import type { ManualMatchingCode } from '../models/ticket-state.js';
import { FAILURE_CODE_TEXTS } from './failure-code-texts.js';

/** What a user sends to get their summary, in each language. */
export const SUMMARY_COMMANDS: Localized<string> = {
  en: 'summary',
  fr: 'résumé',
};

/** The groups of a summary, in this order; other statuses are not shown. */
const SUMMARY_GROUPS = [
  'MATCHED',
  'MANUAL',
  'PENDING_MATCH',
  'FAILED',
  'AWAITING_VALIDATION',
] as const;

/** Lines per group: the message stays under Discord's 2,000 characters. */
const MAX_LINES_PER_GROUP = 5;

/** A group of the summary: its title, then one line per ticket. */
type GroupText<Ticket> = {
  title: (count: number) => string;
  line: (ticket: Ticket) => string;
};

/**
 * `receipt`: `easyJet · €161.70 · 20/11/2026`, or the sending day of a
 * receipt read nothing of. Values come formatted.
 */
type SummaryText = {
  title: (since: string) => string;
  nothingNew: (since: string) => string;
  groups: {
    MATCHED: GroupText<{ receipt: string }>;
    MANUAL: GroupText<{ receipt: string; reason: string }>;
    PENDING_MATCH: GroupText<{ receipt: string; dueDate: string }>;
    FAILED: GroupText<{ receipt: string; reason: string }>;
    AWAITING_VALIDATION: GroupText<{ receipt: string }>;
  };
  /** the last line of a group cut at MAX_LINES_PER_GROUP */
  more: (count: number) => string;
  receipt: (supplier: string, amount: string, date: string) => string;
  unreadReceipt: (sentOn: string) => string;
  /** why a ticket is left to the accountant */
  manualMatching: Record<ManualMatchingCode, string>;
};

const SUMMARY_TEXT: Localized<SummaryText> = {
  en: {
    // 📋 Since 25/11/2026
    title: (since) => `📋 Since ${since}`,
    // 📋 Since 25/11/2026: nothing new.
    nothingNew: (since) => `📋 Since ${since}: nothing new.`,
    groups: {
      // ✅ Matched with a bank payment (1)
      // • easyJet · €161.70 · 20/11/2026
      MATCHED: {
        title: (count) => `✅ Matched with a bank payment (${count})`,
        line: (ticket) => `• ${ticket.receipt}`,
      },
      // ⚠️ To be matched by your accountant (1)
      // • easyJet · €161.70 · 20/11/2026: no bank payment found by 10 days after its due date
      MANUAL: {
        title: (count) => `⚠️ To be matched by your accountant (${count})`,
        line: (ticket) => `• ${ticket.receipt}: ${ticket.reason}`,
      },
      // 📥 In Pennylane, waiting for the payment (1)
      // • easyJet · €161.70 · 20/11/2026 · due 01/12/2026
      PENDING_MATCH: {
        title: (count) => `📥 In Pennylane, waiting for the payment (${count})`,
        line: (ticket) => `• ${ticket.receipt} · due ${ticket.dueDate}`,
      },
      // ❌ Not imported, please send them again (1)
      // • Receipt sent on 28/11/2026: the receipt is not readable
      FAILED: {
        title: (count) => `❌ Not imported, please send them again (${count})`,
        line: (ticket) => `• ${ticket.receipt}: ${ticket.reason}`,
      },
      // ⏳ Waiting for your validation (1)
      // • easyJet · €161.70 · 20/11/2026
      AWAITING_VALIDATION: {
        title: (count) => `⏳ Waiting for your validation (${count})`,
        line: (ticket) => `• ${ticket.receipt}`,
      },
    },
    // • … and 2 more
    more: (count) => `• … and ${count} more`,
    receipt: (supplier, amount, date) => `${supplier} · ${amount} · ${date}`,
    unreadReceipt: (sentOn) => `Receipt sent on ${sentOn}`,
    manualMatching: {
      TICKET_INVOICE_NOT_IN_PENNYLANE:
        'its invoice is no longer in Pennylane (deleted or archived)',
      TICKET_NO_MATCH_IN_TIME:
        'no bank payment found by 10 days after its due date',
    },
  },
  fr: {
    title: (since) => `📋 Depuis le ${since}`,
    nothingNew: (since) => `📋 Depuis le ${since} : rien de nouveau.`,
    groups: {
      MATCHED: {
        title: (count) => `✅ Rapprochés d'un paiement bancaire (${count})`,
        line: (ticket) => `• ${ticket.receipt}`,
      },
      MANUAL: {
        title: (count) => `⚠️ À rapprocher par votre comptable (${count})`,
        line: (ticket) => `• ${ticket.receipt} : ${ticket.reason}`,
      },
      PENDING_MATCH: {
        title: (count) =>
          `📥 Dans Pennylane, en attente du paiement (${count})`,
        line: (ticket) => `• ${ticket.receipt} · échéance le ${ticket.dueDate}`,
      },
      FAILED: {
        title: (count) => `❌ Non importés, merci de les renvoyer (${count})`,
        line: (ticket) => `• ${ticket.receipt} : ${ticket.reason}`,
      },
      AWAITING_VALIDATION: {
        title: (count) => `⏳ En attente de votre validation (${count})`,
        line: (ticket) => `• ${ticket.receipt}`,
      },
    },
    more: (count) => `• … et ${count} de plus`,
    receipt: (supplier, amount, date) => `${supplier} · ${amount} · ${date}`,
    unreadReceipt: (sentOn) => `Justificatif envoyé le ${sentOn}`,
    manualMatching: {
      TICKET_INVOICE_NOT_IN_PENNYLANE:
        "sa facture n'est plus dans Pennylane (supprimée ou archivée)",
      TICKET_NO_MATCH_IN_TIME:
        'aucun paiement bancaire trouvé 10 jours après son échéance',
    },
  },
};

/**
 * Whether the user's text asks for their summary: the command of any
 * language, whatever the user's (case, spaces and accents ignored).
 */
export function isSummaryCommand(text: string | null): boolean {
  if (text === null) return false;
  const command = normalizeCommand(text);
  return Object.values(SUMMARY_COMMANDS).some(
    (summaryCommand) => normalizeCommand(summaryCommand) === command,
  );
}

/** ` Résumé ` → `resume` */
function normalizeCommand(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/**
 * What became of the user's tickets changed `since`, by group. Cancelled
 * and duplicate tickets are left out: the user did it, or knows.
 */
export function summaryMessage(
  tickets: Ticket[],
  since: Date,
  language: Language,
): string {
  const text = SUMMARY_TEXT[language];
  const sinceDate = VALUE_FORMAT_BY_LANGUAGE[language].date(since);
  const sections = SUMMARY_GROUPS.flatMap((status) => {
    const group = tickets.filter((ticket) => ticket.status === status);
    if (group.length === 0) return [];
    const hiddenCount = group.length - MAX_LINES_PER_GROUP;
    return [
      lines(
        text.groups[status].title(group.length),
        ...group
          .slice(0, MAX_LINES_PER_GROUP)
          .map((ticket) => ticketLine(ticket, language)),
        hiddenCount > 0 ? text.more(hiddenCount) : null,
      ),
    ];
  });
  return sections.length === 0
    ? text.nothingNew(sinceDate)
    : [text.title(sinceDate), ...sections].join('\n\n');
}

/** A ticket's line, in the group of its status. */
function ticketLine(ticket: Ticket, language: Language): string {
  const { groups, manualMatching, ...text } = SUMMARY_TEXT[language];
  const format = VALUE_FORMAT_BY_LANGUAGE[language];
  const details = ticket.invoiceDetails;
  // a ticket that failed before the reading has nothing read
  const receipt = details
    ? text.receipt(
        details.supplier.name,
        format.money(details.totalCents, details.currency),
        format.date(details.issuedOn),
      )
    : text.unreadReceipt(format.date(ticket.createdAt));
  const { state } = ticket;
  switch (state.status) {
    case 'MATCHED':
      return groups.MATCHED.line({ receipt });
    case 'MANUAL':
      return groups.MANUAL.line({
        receipt,
        reason: manualMatching[state.errorCode],
      });
    case 'PENDING_MATCH':
      return groups.PENDING_MATCH.line({
        receipt,
        dueDate: format.date(state.invoiceDetails.dueOn),
      });
    case 'FAILED':
      return groups.FAILED.line({
        receipt,
        reason: FAILURE_CODE_TEXTS[language][state.errorCode],
      });
    case 'AWAITING_VALIDATION':
      return groups.AWAITING_VALIDATION.line({ receipt });
    default:
      // not in a summary (see SUMMARY_GROUPS)
      return receipt;
  }
}
