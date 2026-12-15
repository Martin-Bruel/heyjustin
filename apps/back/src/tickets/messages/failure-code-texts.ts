import type { Localized } from '../../i18n/index.js';
import type { FailureCode } from '../models/ticket-state.js';

/**
 * Why a ticket failed, as told to the user: in the reply to their receipt
 * (`rejection.message.ts`) and in their summary. Our fixed texts: no
 * customer data.
 */
export const FAILURE_CODE_TEXTS: Localized<Record<FailureCode, string>> = {
  en: {
    // the reading refused the document
    RECEIPT_CREDIT_NOTE: 'credit notes and refunds are not supported',
    RECEIPT_NOT_A_RECEIPT: 'the document is not a receipt',
    RECEIPT_UNREADABLE: 'the receipt is not readable',
    RECEIPT_SEVERAL_RECEIPTS: 'the document contains several receipts',
    RECEIPT_VAT_BREAKDOWN_UNREADABLE: 'the VAT of each rate could not be read',
    RECEIPT_NO_VAT_RATE: 'no VAT rate is printed',
    RECEIPT_FOREIGN_VAT_RATE: 'only French VAT rates are supported',
    RECEIPT_MISSING_SUPPLIER: 'the supplier is missing or not readable',
    RECEIPT_MISSING_TOTAL: 'the total is missing or not readable',
    RECEIPT_MISSING_VAT: 'the VAT is missing or not readable',
    RECEIPT_MISSING_DATE: 'the date is missing or not readable',
    RECEIPT_MISSING_CURRENCY: 'the currency is missing or not readable',
    RECEIPT_ZERO_TOTAL: 'the total is zero',
    RECEIPT_VAT_ABOVE_TOTAL: 'the VAT exceeds the total',
    RECEIPT_FUTURE_DATE: 'the date is in the future',
    // the AI could not read it
    AI_INVALID_ANSWER: 'AI answer did not match the expected format',
    AI_BUDGET_EXCEEDED: 'AI call exceeded its budget',
    AI_PROVIDER_UNAVAILABLE: 'AI provider unavailable',
    AI_REQUEST_REJECTED: 'AI provider rejected the request',
    AI_UNSUPPORTED_TYPE: 'Document type not supported by the AI provider',
    AI_UNEXPECTED: 'AI call failed unexpectedly',
    // Pennylane, while reading (the suppliers) or importing
    PENNYLANE_NOT_CONNECTED: 'Pennylane is not connected for this company',
    PENNYLANE_UNAUTHORIZED: 'Pennylane token invalid or expired',
    PENNYLANE_FORBIDDEN: 'Pennylane token lacks a permission',
    PENNYLANE_NOT_FOUND: 'Pennylane resource not found',
    PENNYLANE_CONFLICT: 'Pennylane resource in conflict',
    PENNYLANE_REJECTED: 'Pennylane rejected the request',
    PENNYLANE_RATE_LIMITED: 'Pennylane rate limit exceeded',
    PENNYLANE_UNAVAILABLE: 'Pennylane unavailable',
    PENNYLANE_UNSUPPORTED_FILE: 'File type not accepted by Pennylane',
    // ours
    TICKET_READING_UNEXPECTED: 'Could not read the receipt',
    TICKET_RECAP_NOT_SENT: 'Could not send the recap',
    TICKET_CONNECTION_EXPIRED: 'Pennylane was not connected in time',
    TICKET_IMPORT_UNEXPECTED: 'Could not import into Pennylane',
  },
  fr: {
    // the reading refused the document
    RECEIPT_CREDIT_NOTE:
      'les avoirs et les remboursements ne sont pas pris en charge',
    RECEIPT_NOT_A_RECEIPT: "le document n'est pas un justificatif",
    RECEIPT_UNREADABLE: 'le justificatif est illisible',
    RECEIPT_SEVERAL_RECEIPTS: 'le document contient plusieurs justificatifs',
    RECEIPT_VAT_BREAKDOWN_UNREADABLE:
      "la TVA de chaque taux n'a pas pu être lue",
    RECEIPT_NO_VAT_RATE: "aucun taux de TVA n'est indiqué",
    RECEIPT_FOREIGN_VAT_RATE:
      'seuls les taux de TVA français sont pris en charge',
    RECEIPT_MISSING_SUPPLIER: 'le fournisseur est absent ou illisible',
    RECEIPT_MISSING_TOTAL: 'le total est absent ou illisible',
    RECEIPT_MISSING_VAT: 'la TVA est absente ou illisible',
    RECEIPT_MISSING_DATE: 'la date est absente ou illisible',
    RECEIPT_MISSING_CURRENCY: 'la devise est absente ou illisible',
    RECEIPT_ZERO_TOTAL: 'le total est nul',
    RECEIPT_VAT_ABOVE_TOTAL: 'la TVA dépasse le total',
    RECEIPT_FUTURE_DATE: 'la date est dans le futur',
    // the AI could not read it
    AI_INVALID_ANSWER: "la lecture automatique n'a pas donné le format attendu",
    AI_BUDGET_EXCEEDED: 'la lecture automatique a dépassé son budget',
    AI_PROVIDER_UNAVAILABLE:
      'le service de lecture automatique est indisponible',
    AI_REQUEST_REJECTED:
      'le service de lecture automatique a refusé la demande',
    AI_UNSUPPORTED_TYPE:
      "ce type de document n'est pas lu par le service de lecture automatique",
    AI_UNEXPECTED: 'la lecture automatique a échoué de façon inattendue',
    // Pennylane, while reading (the suppliers) or importing
    PENNYLANE_NOT_CONNECTED:
      "Pennylane n'est pas connecté pour votre entreprise",
    PENNYLANE_UNAUTHORIZED: 'le jeton Pennylane est invalide ou expiré',
    PENNYLANE_FORBIDDEN: "le jeton Pennylane n'a pas toutes les autorisations",
    PENNYLANE_NOT_FOUND: 'élément introuvable dans Pennylane',
    PENNYLANE_CONFLICT: 'élément en conflit dans Pennylane',
    PENNYLANE_REJECTED: 'Pennylane a refusé la demande',
    PENNYLANE_RATE_LIMITED: 'trop de demandes envoyées à Pennylane',
    PENNYLANE_UNAVAILABLE: 'Pennylane est indisponible',
    PENNYLANE_UNSUPPORTED_FILE: "Pennylane n'accepte pas ce type de fichier",
    // ours
    TICKET_READING_UNEXPECTED: 'impossible de lire le justificatif',
    TICKET_RECAP_NOT_SENT: "impossible d'envoyer le récapitulatif",
    TICKET_CONNECTION_EXPIRED: "Pennylane n'a pas été connecté à temps",
    TICKET_IMPORT_UNEXPECTED: "impossible d'importer dans Pennylane",
  },
};
