import type { Metadata } from 'next';
import { PennylaneConnection } from '../../pennylane-connection/pennylane-connection';

export const metadata: Metadata = {
  title: 'Connecter Pennylane',
  // reached only from the link sent on WhatsApp
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function PennylaneConnectionPage() {
  return <PennylaneConnection />;
}
