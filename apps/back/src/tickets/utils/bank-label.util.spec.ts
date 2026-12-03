import { labelNamesSupplier } from './bank-label.util.js';

describe('labelNamesSupplier', () => {
  it.each([
    ['in upper case, glued to a reference', 'easyJet', 'EASYJETKDK7NNT'],
    [
      'with accents and a legal form',
      'Brûlerie Validex SAS',
      'BRULERIE VALIDEX 171',
    ],
    ['by one of its words', 'Boulangerie Paul', 'CB PAUL 0029'],
  ])('reads the supplier %s', (_case, supplierName, label) => {
    expect(labelNamesSupplier(label, supplierName)).toBe(true);
  });

  it.each([
    ['another supplier', 'Acme SAS', 'CB RYANAIR'],
    ['only a legal form in common', 'Acme SAS', 'CB SAS PARKING'],
    ['a word under 3 characters', 'BP', 'CB BP 0029'],
    ['no label', 'Acme SAS', null],
  ])('does not see the supplier with %s', (_case, supplierName, label) => {
    expect(labelNamesSupplier(label, supplierName)).toBe(false);
  });
});
