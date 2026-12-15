import {
  type Language,
  type Localized,
  VALUE_FORMAT_BY_LANGUAGE,
} from '../../i18n/index.js';
import type { InvoiceDetails } from '../models/invoice-details.js';

/**
 * The invoice details as the recap and the preview show them, formatted in
 * the user's language.
 */
export type FormattedInvoiceDetails = {
  supplier: string;
  date: string;
  /** an invoice paid later only: the bank matching waits until then */
  dueDate: string | null;
  total: string;
  /** one per VAT rate, the lowest rate first */
  vatLines: { rate: string; vat: string }[];
};

/** Date, due date, total and VAT: the lines under the supplier. */
export const INVOICE_AMOUNTS_TEXT: Localized<
  (details: FormattedInvoiceDetails) => (string | null)[]
> = {
  en: (details) => [
    `Date: ${details.date}`,
    details.dueDate && `Due: ${details.dueDate}`,
    `Total (incl. VAT): ${details.total}`,
    ...details.vatLines.map((line) => `VAT (${line.rate}): ${line.vat}`),
  ],
  fr: (details) => [
    `Date : ${details.date}`,
    details.dueDate && `Échéance : ${details.dueDate}`,
    `Total TTC : ${details.total}`,
    ...details.vatLines.map((line) => `TVA (${line.rate}) : ${line.vat}`),
  ],
};

export function formatInvoiceDetails(
  invoiceDetails: InvoiceDetails,
  language: Language,
): FormattedInvoiceDetails {
  const format = VALUE_FORMAT_BY_LANGUAGE[language];
  const { supplier, issuedOn, dueOn, currency } = invoiceDetails;
  return {
    supplier: supplier.name,
    date: format.date(issuedOn),
    dueDate: dueOn > issuedOn ? format.date(dueOn) : null,
    total: format.money(invoiceDetails.totalCents, currency),
    vatLines: invoiceDetails.vatLines
      .toSorted((a, b) => a.rateBasisPoints - b.rateBasisPoints)
      .map((line) => ({
        rate: format.percent(line.rateBasisPoints),
        vat: format.money(line.vatCents, currency),
      })),
  };
}
