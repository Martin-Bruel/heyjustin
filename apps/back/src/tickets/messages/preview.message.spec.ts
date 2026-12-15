import { InvoiceDetails } from '../models/invoice-details.js';
import { previewMessage } from './preview.message.js';

const invoiceDetails = new InvoiceDetails({
  supplier: {
    name: 'Boulangerie Paul',
    vatNumber: null,
    registrationNumber: null,
    pennylaneId: null,
  },
  issuedOn: new Date('2026-11-01'),
  dueOn: new Date('2026-11-01'),
  totalCents: 1200,
  vatCents: 200,
  vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
  currency: 'EUR',
});

const LINK = 'https://heyjustin.test/connexion-pennylane#code';

describe('the preview', () => {
  it('shows what was read, then the link, in French', () => {
    expect(previewMessage(invoiceDetails, LINK, 'fr')).toBe(
      [
        '🧾 Justificatif lu',
        'Fournisseur : Boulangerie Paul',
        'Date : 01/11/2026',
        // Intl's no-break spaces, as in every French amount
        'Total TTC : 12,00\u00a0€',
        'TVA (20\u00a0%) : 2,00\u00a0€',
        '',
        "Pour l'envoyer dans Pennylane, connectez votre compte (lien valable 23 h) :",
        LINK,
      ].join('\n'),
    );
  });

  it('says neither new nor existing: the suppliers are not known yet', () => {
    const preview = previewMessage(invoiceDetails, LINK, 'en');

    expect(preview).toContain('Supplier: Boulangerie Paul\n');
    expect(preview).not.toContain('in Pennylane)');
  });
});
