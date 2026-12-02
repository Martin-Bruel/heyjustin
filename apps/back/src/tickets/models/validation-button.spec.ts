import { randomUUID } from 'node:crypto';
import { ValidationButton } from './validation-button.js';

describe('ValidationButton', () => {
  it('reads back the id it writes', () => {
    const button = new ValidationButton('cancel', 't1');

    expect(button.id).toBe('ticket:cancel:t1');
    expect(ValidationButton.fromId(button.id)).toEqual(button);
  });

  it('ignores ids that are not validation buttons', () => {
    expect(ValidationButton.fromId('other:validate:t1')).toBeNull();
    expect(ValidationButton.fromId('ticket:delete:t1')).toBeNull();
    expect(ValidationButton.fromId('ticket:validate')).toBeNull();
  });

  it('gives the recap its buttons, each carrying its answer', () => {
    const buttons = ValidationButton.recapButtons('t1');

    expect(buttons.map((b) => [b.label, b.style])).toEqual([
      ['Validate', 'success'],
      ['Cancel', 'danger'],
    ]);
    expect(buttons.map((b) => ValidationButton.fromId(b.id))).toEqual([
      new ValidationButton('validate', 't1'),
      new ValidationButton('cancel', 't1'),
    ]);
  });

  it('fits the tightest app limit, 64 bytes (Telegram)', () => {
    const id = new ValidationButton('validate', randomUUID()).id;

    expect(Buffer.byteLength(id)).toBeLessThanOrEqual(64);
  });
});
