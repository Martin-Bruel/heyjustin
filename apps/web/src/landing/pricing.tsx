import { TRIAL_URL } from '../whatsapp';
import { SectionTitle } from './section-title';

export function Pricing() {
  return (
    <section id="tarifs" className="bg-ink text-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-10 px-6 py-22 sm:px-8">
        <div className="flex min-w-0 flex-[999_1_26rem] flex-col gap-4">
          <SectionTitle>Tes 10 premières factures sont offertes.</SectionTitle>
          <p className="max-w-xl text-lg leading-relaxed text-paper/80">
            Essaie sur tes vraies factures, sans carte bancaire.
          </p>
        </div>
        <a
          href={TRIAL_URL}
          className="rounded-2xl bg-light-sage px-7 py-4 text-lg font-semibold text-ink hover:bg-paper"
        >
          Essayer gratuitement
        </a>
      </div>
    </section>
  );
}
