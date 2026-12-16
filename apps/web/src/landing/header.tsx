import Link from 'next/link';
import { TRIAL_URL } from '../whatsapp';

export function Header() {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-6 sm:px-8">
      <Link href="/">
        <img src="/justin-logo.svg" alt="justin, accueil" className="h-9" />
      </Link>
      <nav className="flex items-center gap-7 font-medium">
        <a href="#comment" className="hidden hover:text-sage md:inline">
          Comment ça marche
        </a>
        <a href="#tarifs" className="hidden hover:text-sage md:inline">
          Tarifs
        </a>
        <a href="#questions" className="hidden hover:text-sage md:inline">
          Questions
        </a>
        <a
          href={TRIAL_URL}
          className="rounded-xl bg-sage px-5 py-3 font-semibold text-white hover:bg-ink"
        >
          Essayer
        </a>
      </nav>
    </header>
  );
}
