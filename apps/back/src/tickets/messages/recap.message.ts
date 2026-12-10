import {
  type Language,
  lines,
  type Localized,
  VALUE_FORMAT_BY_LANGUAGE,
} from '../../i18n/index.js';
import type { MessageButton } from '../../messaging/index.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import { ValidationButton } from '../models/validation-button.js';
import { SUMMARY_COMMANDS } from './summary.message.js';

/** What the recap shows, formatted in the user's language. */
type Recap = {
  supplier: string;
  isNewSupplier: boolean;
  date: string;
  /** an invoice paid later only: the bank matching waits until then */
  dueDate: string | null;
  total: string;
  /** one per VAT rate, the lowest rate first */
  vatLines: { rate: string; vat: string }[];
  summaryCommand: string;
};

const RECAP_TEXT: Localized<(recap: Recap) => string> = {
  en: (recap) =>
    lines(
      '🧾 New receipt',
      `Supplier: ${recap.supplier} (${recap.isNewSupplier ? 'new' : 'existing'} in Pennylane)`,
      `Date: ${recap.date}`,
      recap.dueDate && `Due: ${recap.dueDate}`,
      `Total (incl. VAT): ${recap.total}`,
      ...recap.vatLines.map((line) => `VAT (${line.rate}): ${line.vat}`),
      '',
      'Something wrong? Cancel, then send the receipt again with a hint as its caption (e.g. "supplier: ASF").',
      `Send "${recap.summaryCommand}" anytime to see what became of your receipts.`,
    ),
  fr: (recap) =>
    lines(
      '🧾 Nouveau justificatif',
      `Fournisseur : ${recap.supplier} (${recap.isNewSupplier ? 'nouveau' : 'existant'} dans Pennylane)`,
      `Date : ${recap.date}`,
      recap.dueDate && `Échéance : ${recap.dueDate}`,
      `Total TTC : ${recap.total}`,
      ...recap.vatLines.map((line) => `TVA (${line.rate}) : ${line.vat}`),
      '',
      'Une erreur ? Annulez, puis renvoyez le justificatif avec une précision en légende (ex. : « fournisseur : ASF »).',
      `Envoyez « ${recap.summaryCommand} » à tout moment pour savoir ce que sont devenus vos justificatifs.`,
    ),
};

const BUTTON_LABELS: Localized<{ validate: string; cancel: string }> = {
  en: { validate: 'Validate', cancel: 'Cancel' },
  fr: { validate: 'Valider', cancel: 'Annuler' },
};

/**
 * The recap of what was read, sent for validation with its buttons. Nothing
 * is sent after it: it names the summary command (decision 023). A misread
 * is corrected by sending the receipt again with a hint as its caption
 * (decision 031).
 */
export function recapMessage(
  invoiceDetails: InvoiceDetails,
  language: Language,
): string {
  const format = VALUE_FORMAT_BY_LANGUAGE[language];
  const { supplier, issuedOn, dueOn, currency } = invoiceDetails;
  return RECAP_TEXT[language]({
    supplier: supplier.name,
    isNewSupplier: supplier.pennylaneId === null,
    date: format.date(issuedOn),
    dueDate: dueOn > issuedOn ? format.date(dueOn) : null,
    total: format.money(invoiceDetails.totalCents, currency),
    vatLines: invoiceDetails.vatLines
      .toSorted((a, b) => a.rateBasisPoints - b.rateBasisPoints)
      .map((line) => ({
        rate: format.percent(line.rateBasisPoints),
        vat: format.money(line.vatCents, currency),
      })),
    summaryCommand: SUMMARY_COMMANDS[language],
  });
}

/** The recap's buttons for a ticket: validate, then cancel. */
export function recapButtons(
  ticketId: string,
  language: Language,
): MessageButton[] {
  const labels = BUTTON_LABELS[language];
  return [
    {
      id: new ValidationButton('validate', ticketId).id,
      label: labels.validate,
      style: 'success',
    },
    {
      id: new ValidationButton('cancel', ticketId).id,
      label: labels.cancel,
      style: 'danger',
    },
  ];
}
