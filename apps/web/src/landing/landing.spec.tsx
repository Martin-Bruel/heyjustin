import { render, screen } from '@testing-library/react';
import LandingPage from '../app/page';

describe('the landing page', () => {
  it('opens the conversation with Justin from every button, its first message prefilled', () => {
    render(<LandingPage />);

    const trialLinks = screen.getAllByRole('link', {
      name: /essayer|commencer/i,
    });
    expect(trialLinks).toHaveLength(4);
    for (const link of trialLinks) {
      expect(link).toHaveAttribute(
        'href',
        'https://wa.me/33600000000?text=Bonjour%20Justin%20!',
      );
    }
    expect(screen.getByRole('img', { name: /QR code/ })).toBeInTheDocument();
  });
});
