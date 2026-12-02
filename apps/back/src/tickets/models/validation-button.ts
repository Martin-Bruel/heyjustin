import type { MessageButton } from '../../messaging/index.js';

/** The user's answer to a recap. */
export type ValidationAnswer = 'validate' | 'cancel';

const ID_PREFIX = 'ticket';

/**
 * A recap button: the answer it gives for a ticket. Its `id` is what the
 * messaging app keeps on the button and sends back on a click
 * (`ticket:validate:<ticketId>`); `fromId` reads it back. The only place that
 * writes or reads that format.
 *
 * At most 64 bytes, the tightest limit of the apps (Telegram's
 * `callback_data`; Discord 100, WhatsApp 256): 52 with a UUID.
 * Not trusted on a click: the ticket's owner and status are checked.
 */
export class ValidationButton {
  constructor(
    readonly answer: ValidationAnswer,
    readonly ticketId: string,
  ) {}

  /** The recap's buttons for a ticket: validate, then cancel. */
  static recapButtons(ticketId: string): MessageButton[] {
    return [
      {
        id: new ValidationButton('validate', ticketId).id,
        label: 'Validate',
        style: 'success',
      },
      {
        id: new ValidationButton('cancel', ticketId).id,
        label: 'Cancel',
        style: 'danger',
      },
    ];
  }

  /** `null` when the id is not one of ours (another button, another feature). */
  static fromId(id: string): ValidationButton | null {
    const [prefix, answer, ticketId] = id.split(':');
    if (prefix !== ID_PREFIX || !ticketId) return null;
    if (answer !== 'validate' && answer !== 'cancel') return null;
    return new ValidationButton(answer, ticketId);
  }

  get id(): string {
    return `${ID_PREFIX}:${this.answer}:${this.ticketId}`;
  }
}
