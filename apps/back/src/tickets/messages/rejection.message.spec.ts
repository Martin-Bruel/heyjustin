import {
  processingFailureMessage,
  severalFilesMessage,
  unsupportedFileMessage,
} from './rejection.message.js';

describe('the replies to a receipt we cannot take', () => {
  it("tells why it failed, in the user's language", () => {
    expect(processingFailureMessage('RECEIPT_CREDIT_NOTE', 'en')).toBe(
      '❌ I could not process this receipt: credit notes and refunds are not supported. Please send it again.',
    );
    expect(processingFailureMessage('RECEIPT_CREDIT_NOTE', 'fr')).toBe(
      "❌ Je n'ai pas pu traiter ce justificatif : les avoirs et les remboursements ne sont pas pris en charge. Merci de le renvoyer.",
    );
  });

  it('asks for one receipt per message, and for a file it can read', () => {
    expect(severalFilesMessage(3, 'fr')).toBe(
      "Ce message contient 3 fichiers. Merci d'envoyer un seul justificatif par message pour que je puisse le traiter.",
    );
    expect(unsupportedFileMessage('fr')).toBe(
      "Je ne peux pas lire ce type de fichier. Merci d'envoyer le justificatif en photo (JPEG ou PNG) ou en PDF.",
    );
  });
});
