import { type Language, lines, type Localized } from '../../i18n/index.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import {
  type FormattedInvoiceDetails,
  formatInvoiceDetails,
  INVOICE_AMOUNTS_TEXT,
} from './invoice-details-text.js';

/** What the preview shows, formatted in the user's language. */
type Preview = FormattedInvoiceDetails & { connectionLink: string };

const PREVIEW_TEXT: Localized<(preview: Preview) => string> = {
  en: (preview) =>
    lines(
      '🧾 Receipt read',
      `Supplier: ${preview.supplier}`,
      ...INVOICE_AMOUNTS_TEXT.en(preview),
      '',
      'To send it to Pennylane, connect your account (link valid for 23 hours):',
      preview.connectionLink,
    ),
  fr: (preview) =>
    lines(
      '🧾 Justificatif lu',
      `Fournisseur : ${preview.supplier}`,
      ...INVOICE_AMOUNTS_TEXT.fr(preview),
      '',
      "Pour l'envoyer dans Pennylane, connectez votre compte (lien valable 23 h) :",
      preview.connectionLink,
    ),
};

/**
 * What was read on a receipt received before the company connected
 * Pennylane, with the link to connect it (decision 034). No buttons: once
 * connected, the receipt is read again and its recap asks for the
 * validation. Neither "new" nor "existing": the company's suppliers are not
 * known yet.
 */
export function previewMessage(
  invoiceDetails: InvoiceDetails,
  connectionLink: string,
  language: Language,
): string {
  return PREVIEW_TEXT[language]({
    ...formatInvoiceDetails(invoiceDetails, language),
    connectionLink,
  });
}
