import { SectionTitle } from './section-title';

const STEPS = [
  {
    title: 'Paye, prends la photo',
    text: 'Au resto, à la station, chez le fournisseur : une photo du ticket ou de la facture, ou le PDF reçu par mail.',
  },
  {
    title: 'Envoie-la à Justin',
    text: 'Sur WhatsApp, comme à un collègue. Justin lit le fournisseur, la date, le total et la TVA en quelques secondes.',
  },
  {
    title: 'Valide, c’est rangé',
    text: 'Un clic sur Valider : la facture est dans Pennylane, avec son justificatif, et se rapproche toute seule de ton paiement.',
  },
];

export function HowItWorks() {
  return (
    <section id="comment" className="bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-22 sm:px-8">
        <SectionTitle>Payer, envoyer, oublier.</SectionTitle>
        <ol className="grid gap-10 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex flex-col gap-3.5">
              <span className="flex size-11 items-center justify-center rounded-full bg-sage/15 text-lg font-bold text-sage">
                {index + 1}
              </span>
              <h3 className="text-[1.375rem] font-semibold tracking-tight">
                {step.title}
              </h3>
              <p className="text-[1.0625rem] leading-relaxed text-ink/80">
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
