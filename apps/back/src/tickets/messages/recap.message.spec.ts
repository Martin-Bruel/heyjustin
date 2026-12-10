import {
  InvoiceDetails,
  type InvoiceDetailsProps,
} from '../models/invoice-details.js';
import { ValidationButton } from '../models/validation-button.js';
import { recapButtons, recapMessage } from './recap.message.js';

/** The recap, as an English user reads it. */
const englishRecap = (invoiceDetails: InvoiceDetails) =>
  recapMessage(invoiceDetails, 'en');

const invoiceDetailsWith = (
  overrides: Partial<InvoiceDetailsProps> = {},
): InvoiceDetails =>
  new InvoiceDetails({
    supplier: {
      name: 'easyJet Airline Company Limited',
      vatNumber: null,
      registrationNumber: null,
      pennylaneId: null,
    },
    issuedOn: new Date('2026-11-01'),
    dueOn: new Date('2026-11-01'),
    totalCents: 123456,
    vatCents: 20576,
    vatLines: [{ rateBasisPoints: 2000, netCents: 102880, vatCents: 20576 }],
    currency: 'EUR',
    ...overrides,
  });

describe('the recap', () => {
  it('formats the recap in English, with day-first dates', () => {
    const recap = englishRecap(invoiceDetailsWith());

    expect(recap).toContain(
      'Supplier: easyJet Airline Company Limited (new in Pennylane)',
    );
    expect(recap).toContain('Date: 01/11/2026');
    expect(recap).toContain('Total (incl. VAT): €1,234.56');
    expect(recap).toContain('VAT (20%): €205.76');
    // paid at once: no due date
    expect(recap).not.toContain('Due');
  });

  it('shows the due date of an invoice paid later', () => {
    const recap = englishRecap(
      invoiceDetailsWith({ dueOn: new Date('2026-12-01') }),
    );

    expect(recap).toContain('Date: 01/11/2026\nDue: 01/12/2026');
  });

  it('shows the existing supplier under its Pennylane name', () => {
    const recap = englishRecap(
      invoiceDetailsWith({
        supplier: {
          // as Pennylane has it
          pennylaneId: 1,
          name: 'easyJet',
          vatNumber: null,
          registrationNumber: null,
        },
      }),
    );

    expect(recap).toContain('Supplier: easyJet (existing in Pennylane)');
  });

  it('shows decimal VAT rates', () => {
    expect(
      englishRecap(
        invoiceDetailsWith({
          totalCents: 1055,
          vatCents: 55,
          vatLines: [{ rateBasisPoints: 550, netCents: 1000, vatCents: 55 }],
        }),
      ),
    ).toContain('VAT (5.5%): €0.55');
  });

  it('shows one VAT line per rate, the lowest rate first', () => {
    const recap = englishRecap(
      invoiceDetailsWith({
        totalCents: 8960,
        vatCents: 951,
        vatLines: [
          { rateBasisPoints: 2000, netCents: 1501, vatCents: 300 },
          { rateBasisPoints: 1000, netCents: 6508, vatCents: 651 },
        ],
      }),
    );

    expect(recap).toContain('VAT (10%): €6.51\nVAT (20%): €3.00');
  });

  it('tells how to correct a misread: cancel, send again with a hint', () => {
    expect(englishRecap(invoiceDetailsWith())).toContain(
      'Something wrong? Cancel, then send the receipt again with a hint as its caption (e.g. "supplier: ASF").',
    );
  });

  it('ends the recap with the summary command', () => {
    expect(englishRecap(invoiceDetailsWith())).toMatch(
      /Send "summary" anytime to see what became of your receipts\.$/,
    );
  });

  it('writes the recap in French, with French formats', () => {
    expect(
      recapMessage(invoiceDetailsWith({ dueOn: new Date('2026-12-01') }), 'fr'),
    ).toBe(
      [
        '🧾 Nouveau justificatif',
        'Fournisseur : easyJet Airline Company Limited (nouveau dans Pennylane)',
        'Date : 01/11/2026',
        'Échéance : 01/12/2026',
        'Total TTC : 1\u202f234,56\u00a0€',
        'TVA (20\u00a0%) : 205,76\u00a0€',
        '',
        'Une erreur ? Annulez, puis renvoyez le justificatif avec une précision en légende (ex. : « fournisseur : ASF »).',
        'Envoyez « résumé » à tout moment pour savoir ce que sont devenus vos justificatifs.',
      ].join('\n'),
    );
  });

  it('gives the recap its buttons, each carrying its answer', () => {
    const buttons = recapButtons('t1', 'en');

    expect(buttons.map((b) => [b.label, b.style])).toEqual([
      ['Validate', 'success'],
      ['Cancel', 'danger'],
    ]);
    expect(recapButtons('t1', 'fr').map((b) => b.label)).toEqual([
      'Valider',
      'Annuler',
    ]);
    expect(buttons.map((b) => ValidationButton.fromId(b.id))).toEqual([
      new ValidationButton('validate', 't1'),
      new ValidationButton('cancel', 't1'),
    ]);
  });
});
