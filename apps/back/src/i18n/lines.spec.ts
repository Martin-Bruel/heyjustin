import { lines } from './lines.js';

describe('lines', () => {
  it('joins the lines of a message, leaving out those that do not apply', () => {
    expect(lines('Date: 01/11/2026', null, 'Total: €12.00', '', 'Bye')).toBe(
      'Date: 01/11/2026\nTotal: €12.00\n\nBye',
    );
  });
});
