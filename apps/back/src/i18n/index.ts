/**
 * Public API of i18n: other modules import from here only. Our own code, no
 * i18n library (decisions 025, 027).
 */
export type { Language, Localized } from './language.js';
export { lines } from './lines.js';
export { VALUE_FORMAT_BY_LANGUAGE } from './value-format.js';
