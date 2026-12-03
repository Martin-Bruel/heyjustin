/**
 * Whether a bank transaction's label names a supplier, for the bank matching
 * rule (decision 022, MatchTicketsService): no I/O, no state.
 */

/** Words of a supplier name that do not name it: legal forms, generic words. */
const NON_DISTINCTIVE_WORDS = new Set([
  'SAS',
  'SASU',
  'SARL',
  'EURL',
  'SNC',
  'SCI',
  'SCOP',
  'SELARL',
  'LTD',
  'LIMITED',
  'COMPANY',
  'INC',
  'LLC',
  'PLC',
  'CORP',
  'GMBH',
  'GROUP',
  'GROUPE',
  'FRANCE',
  'SOCIETE',
  'STE',
  'ETS',
  'ETABLISSEMENTS',
  'THE',
  'LES',
  'DES',
  'AND',
]);

/**
 * Whether a bank label names the supplier: a distinctive word of its name (3
 * characters or more, not a legal form) is in the label, compared without
 * case, accents or punctuation. "BRUEL VALIDEX 171 0029" names "Bruel
 * Validex SAS"; "EASYJETKDK7NNT" names "easyJet".
 */
export function labelNamesSupplier(
  label: string | null,
  supplierName: string,
): boolean {
  if (!label) return false;
  const normalizedLabel = normalize(label);
  return normalize(supplierName)
    .split(' ')
    .some(
      (word) =>
        word.length >= 3 &&
        !NON_DISTINCTIVE_WORDS.has(word) &&
        normalizedLabel.includes(word),
    );
}

/** Upper case, without accents; anything but letters and digits is a space. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}
