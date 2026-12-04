/** The replies to a receipt we cannot take: the user must send it again. */

export function formatOneReceiptPerMessage(fileCount: number): string {
  return `This message contains ${fileCount} files. Please send one receipt per message so I can process it.`;
}

export function formatUnsupportedFile(): string {
  return 'I cannot read this file type. Please send the receipt as a photo (JPEG or PNG) or a PDF.';
}

/** The issue is one of our fixed failure texts: no customer data. */
export function formatProcessingFailure(issue: string): string {
  return `❌ I could not process this receipt: ${issue}. Please send it again.`;
}
