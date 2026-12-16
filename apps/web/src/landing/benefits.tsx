import { SectionTitle } from './section-title';

const BENEFITS = [
  {
    title: 'Le justificatif, tout de suite',
    text: 'Envoyé le jour même, pas retrouvé froissé en fin de mois.',
  },
  {
    title: 'Rapproché de la banque',
    text: 'Justin retrouve le paiement correspondant sur ton compte et fait le lien dans Pennylane.',
  },
  {
    title: 'Ton fournisseur, pas un doublon',
    text: 'Justin reprend le fournisseur que Pennylane connaît déjà, ou le crée s’il est nouveau.',
  },
  {
    title: 'Rien à installer',
    text: 'Pas d’appli de plus : WhatsApp, que tu as déjà.',
  },
];

export function Benefits() {
  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-22 sm:px-8">
      <SectionTitle>
        Ton comptable ne te court plus après les justificatifs.
      </SectionTitle>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {BENEFITS.map((benefit) => (
          <div
            key={benefit.title}
            className="flex flex-col gap-2.5 rounded-[20px] bg-ink/5 p-7"
          >
            <h3 className="text-xl font-semibold tracking-tight">
              {benefit.title}
            </h3>
            <p className="leading-relaxed text-ink/80">{benefit.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
