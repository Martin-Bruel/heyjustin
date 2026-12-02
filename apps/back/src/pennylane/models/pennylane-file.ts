/** A file to attach to an invoice in Pennylane. */
export interface PennylaneFile {
  data: Buffer;
  mimeType: string;
  filename: string | null;
}

/** What Pennylane accepts as an attachment (max 100 MB). */
export const ACCEPTED_FILE_TYPES: ReadonlyMap<string, string> = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/tiff', 'tiff'],
  ['image/bmp', 'bmp'],
  ['image/gif', 'gif'],
]);
