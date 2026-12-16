/**
 * A conversation with Justin, drawn: a receipt sent, then its recap to
 * validate. Until the demo video. Decorative: the text beside it says the
 * same, screen readers skip it.
 */
export function ChatDemo() {
  return (
    <div
      aria-hidden="true"
      className="w-[340px] max-w-full rounded-[44px] bg-ink p-3"
    >
      <div className="flex min-h-[540px] flex-col gap-3 rounded-[34px] bg-paper px-4 pt-5 pb-6">
        <div className="flex items-center gap-2.5 border-b border-ink/10 pb-2.5">
          <img src="/justin-icon.svg" alt="" className="size-9 rounded-full" />
          <span className="font-semibold">Justin</span>
        </div>

        <div className="self-end rounded-2xl rounded-br-sm bg-light-sage/60 p-2">
          <div className="flex h-[150px] w-[120px] flex-col gap-2 rounded-md bg-white px-2.5 py-3">
            <span className="h-1.5 w-3/5 rounded-full bg-ink/20" />
            <span className="h-1 w-11/12 rounded-full bg-ink/10" />
            <span className="h-1 w-3/4 rounded-full bg-ink/10" />
            <span className="h-1 w-5/6 rounded-full bg-ink/10" />
            <span className="h-1 w-1/2 rounded-full bg-ink/10" />
            <span className="mt-auto h-1.5 w-2/3 rounded-full bg-ink/20" />
          </div>
        </div>

        <div className="flex max-w-[260px] flex-col gap-0.5 self-start rounded-2xl rounded-bl-sm bg-white px-3.5 py-3 text-sm leading-normal">
          <strong className="font-semibold">Nouveau justificatif</strong>
          <span>
            Fournisseur : Boulangerie du Port (existant dans Pennylane)
          </span>
          <span>Date : 12/12/2026</span>
          <span>Total TTC : 18,60 €</span>
          <span>TVA (5,5 %) : 0,97 €</span>
        </div>
        <div className="flex max-w-[288px] gap-2 text-center text-sm font-semibold text-sage">
          <span className="flex-1 rounded-xl bg-white p-2.5">Valider</span>
          <span className="flex-1 rounded-xl bg-white p-2.5">Annuler</span>
        </div>
      </div>
    </div>
  );
}
