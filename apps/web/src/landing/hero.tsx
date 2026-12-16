import { TRIAL_URL } from '../whatsapp';
import { ChatDemo } from './chat-demo';
import { QrCode } from './qr-code';

export function Hero() {
  return (
    <section className="mx-auto flex max-w-6xl flex-wrap items-center gap-16 px-6 pt-14 pb-24 sm:px-8">
      <div className="flex min-w-0 flex-[999_1_30rem] flex-col gap-7">
        <h1 className="text-5xl leading-none font-bold tracking-tight md:text-6xl lg:text-7xl">
          Une facture pro ?
          <br />
          Envoie-la à Justin.
        </h1>
        <p className="max-w-xl text-xl leading-relaxed text-ink/80">
          Une photo sur WhatsApp. Justin la lit, tu valides d’un clic, et elle
          arrive dans Pennylane, rapprochée de ton paiement.
        </p>
        <div className="flex flex-wrap items-center gap-6">
          <a
            href={TRIAL_URL}
            className="rounded-2xl bg-sage px-7 py-4 text-lg font-semibold text-white hover:bg-ink"
          >
            Essayer avec 10 factures offertes
          </a>
          {/* on a computer: the phone scans it (on a phone, the button) */}
          <div className="hidden items-center gap-3.5 md:flex">
            <QrCode
              url={TRIAL_URL}
              label="QR code de la conversation WhatsApp avec Justin"
              className="size-24 rounded-xl"
            />
            <span className="max-w-36 text-sm leading-snug text-ink/80">
              Ou scanne avec ton téléphone
            </span>
          </div>
        </div>
        <p className="text-sm text-ink/70">
          Rien à installer · Branché sur ton compte Pennylane
        </p>
      </div>

      <div className="flex flex-[1_1_20rem] justify-center">
        <ChatDemo />
      </div>
    </section>
  );
}
