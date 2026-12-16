import { TRIAL_URL } from '../whatsapp';

export function TryIt() {
  return (
    <section id="essayer" className="mx-auto max-w-6xl px-6 pb-24 sm:px-8">
      <div className="flex flex-col items-center gap-6 rounded-[28px] bg-sage px-6 py-16 text-center text-white sm:px-12">
        <h2 className="text-3xl leading-tight font-bold tracking-tight md:text-5xl">
          Ta prochaine facture, envoie-la à Justin.
        </h2>
        <a
          href={TRIAL_URL}
          className="rounded-2xl bg-paper px-7 py-4 text-lg font-semibold text-ink hover:bg-white"
        >
          Commencer avec 10 factures offertes
        </a>
      </div>
    </section>
  );
}
