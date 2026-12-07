import type { FailureCode } from '../models/ticket-state.js';
import { FAILURE_CODE_TEXTS } from './failure-code-text.js';

/** The replies to a receipt we cannot take: the user must send it again. */

export function formatOneReceiptPerMessage(fileCount: number): string {
  return `This message contains ${fileCount} files. Please send one receipt per message so I can process it.`;
}

export function formatUnsupportedFile(): string {
  return 'I cannot read this file type. Please send the receipt as a photo (JPEG or PNG) or a PDF.';
}

export function formatProcessingFailure(errorCode: FailureCode): string {
  return `❌ I could not process this receipt: ${FAILURE_CODE_TEXTS[errorCode]}. Please send it again.`;
}
