import type { Language, Localized } from '../../i18n/index.js';
import type { FailureCode } from '../models/ticket-state.js';
import { FAILURE_CODE_TEXTS } from './failure-code-texts.js';

/** The replies to a receipt we cannot take: the user must send it again. */

const SEVERAL_FILES_TEXT: Localized<(fileCount: number) => string> = {
  en: (fileCount) =>
    `This message contains ${fileCount} files. Please send one receipt per message so I can process it.`,
  fr: (fileCount) =>
    `Ce message contient ${fileCount} fichiers. Merci d'envoyer un seul justificatif par message pour que je puisse le traiter.`,
};

const UNSUPPORTED_FILE_TEXT: Localized<string> = {
  en: 'I cannot read this file type. Please send the receipt as a photo (JPEG or PNG) or a PDF.',
  fr: "Je ne peux pas lire ce type de fichier. Merci d'envoyer le justificatif en photo (JPEG ou PNG) ou en PDF.",
};

/** `reason`: why, one of FAILURE_CODE_TEXTS. */
const PROCESSING_FAILURE_TEXT: Localized<(reason: string) => string> = {
  en: (reason) =>
    `❌ I could not process this receipt: ${reason}. Please send it again.`,
  fr: (reason) =>
    `❌ Je n'ai pas pu traiter ce justificatif : ${reason}. Merci de le renvoyer.`,
};

export function severalFilesMessage(
  fileCount: number,
  language: Language,
): string {
  return SEVERAL_FILES_TEXT[language](fileCount);
}

export function unsupportedFileMessage(language: Language): string {
  return UNSUPPORTED_FILE_TEXT[language];
}

export function processingFailureMessage(
  errorCode: FailureCode,
  language: Language,
): string {
  return PROCESSING_FAILURE_TEXT[language](
    FAILURE_CODE_TEXTS[language][errorCode],
  );
}
