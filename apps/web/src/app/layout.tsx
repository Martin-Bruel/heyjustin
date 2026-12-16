import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// downloaded at build time and served by this site: the browser never
// calls Google
const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree' });

export const metadata: Metadata = {
  title: {
    default: 'HeyJustin · Tes factures pro dans Pennylane, depuis WhatsApp',
    template: '%s · HeyJustin',
  },
  description:
    "Envoie la photo d'une facture ou d'un ticket à Justin sur WhatsApp : il la lit, tu valides d'un clic, et elle arrive dans Pennylane, rapprochée de ton paiement. 10 factures offertes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={figtree.variable}>
      <body className="bg-paper font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
