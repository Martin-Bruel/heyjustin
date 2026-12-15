import type { Language, Localized } from '../../i18n/index.js';

/** The answer to a first message without a receipt: what to send. */
const WELCOME_TEXT: Localized<string> = {
  en: "Hello, I'm Justin 👋\nSend me a photo or a PDF of a receipt or an invoice: I read it, you validate the recap, and it goes to Pennylane.",
  fr: "Bonjour, je suis Justin 👋\nEnvoyez-moi la photo ou le PDF d'un justificatif (facture, ticket de caisse) : je le lis, vous validez le récapitulatif, et il part dans Pennylane.",
};

export function welcomeMessage(language: Language): string {
  return WELCOME_TEXT[language];
}
