/**
 * The lines of a message, joined; a `null` line (a detail that does not
 * apply, e.g. no due date) is left out.
 */
export function lines(...messageLines: (string | null)[]): string {
  return messageLines.filter((line) => line !== null).join('\n');
}
