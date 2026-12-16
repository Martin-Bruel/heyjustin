'use client';

import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { WHATSAPP_URL } from '../whatsapp';
import {
  checkConnectionLink,
  type ConnectionOutcome,
  connectPennylane,
} from './connection-api';

/** What the page shows: its link being checked, the form, or how it ended. */
type Step = 'checking' | 'unavailable' | 'expired' | 'form' | 'connected';

/** Why the token was not saved: the form shows it, the link still usable. */
type Refusal = Exclude<
  ConnectionOutcome,
  { kind: 'connected' } | { kind: 'expired' }
>;

/** The scopes the back requires, named and ordered as in Pennylane's settings. */
const SCOPE_LABELS: Record<string, string> = {
  'file_attachments:all': 'Fichiers : Lecture et écriture',
  'supplier_invoices:all': 'Factures fournisseurs : Lecture et écriture',
  'suppliers:all': 'Fournisseurs : Lecture et écriture',
  'transactions:readonly': 'Transactions : Lecture seule',
};

const BUTTON_CLASSES =
  'rounded-xl bg-sage px-6 py-3.5 font-semibold text-white hover:bg-ink disabled:opacity-60';

/**
 * The page of the link sent with a receipt's preview (decision 034): the
 * company's Pennylane token is pasted here, never in the conversation. The
 * link's code is the URL fragment: never sent to the web server.
 */
export function PennylaneConnection() {
  const [step, setStep] = useState<Step>('checking');

  useEffect(() => {
    void checkConnectionLink(window.location.hash.slice(1)).then((check) =>
      setStep(check === 'usable' ? 'form' : check),
    );
  }, []);

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-10 px-6 py-10">
      <img src="/justin-logo.svg" alt="justin" className="h-9 self-start" />

      {step === 'checking' && <p>Vérification du lien…</p>}
      {step === 'unavailable' && (
        <Outcome
          title="Le lien n’a pas pu être vérifié"
          text="Vérifiez votre connexion internet, puis réessayez."
        >
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={BUTTON_CLASSES}
          >
            Réessayer
          </button>
        </Outcome>
      )}
      {step === 'expired' && (
        <Outcome
          title="Ce lien n’est plus valable"
          text="Il a expiré ou a déjà servi. Renvoyez votre justificatif à Justin sur WhatsApp : vous recevrez un nouveau lien."
        >
          <a href={WHATSAPP_URL} className={BUTTON_CLASSES}>
            Retour à WhatsApp
          </a>
        </Outcome>
      )}
      {step === 'form' && (
        <TokenForm
          onConnected={() => setStep('connected')}
          onExpired={() => setStep('expired')}
        />
      )}
      {step === 'connected' && (
        <Outcome
          title="Pennylane est connecté"
          text="Retournez sur WhatsApp : Justin relit votre justificatif et vous l’envoie à valider."
        >
          <a href={WHATSAPP_URL} className={BUTTON_CLASSES}>
            Retour à WhatsApp
          </a>
        </Outcome>
      )}
    </main>
  );
}

/** How the page ends: what happened, and what to do next. */
function Outcome({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-5">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-lg leading-relaxed text-ink/80">{text}</p>
      {children}
    </div>
  );
}

/** The guide to create the token, its field, and why it was refused. */
function TokenForm({
  onConnected,
  onExpired,
}: {
  onConnected: () => void;
  onExpired: () => void;
}) {
  const [token, setToken] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSending(true);
    const outcome = await connectPennylane(
      window.location.hash.slice(1),
      token,
    );
    setIsSending(false);
    if (outcome.kind === 'connected') onConnected();
    else if (outcome.kind === 'expired') onExpired();
    else setRefusal(outcome);
  }

  return (
    <form onSubmit={connect} className="flex flex-col gap-7">
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">
          Connectez Pennylane
        </h1>
        <p className="text-lg leading-relaxed text-ink/80">
          Justin envoie vos justificatifs dans votre Pennylane : il lui faut
          pour cela un token d’API de votre entreprise.
        </p>
      </div>

      <ol className="flex list-decimal flex-col gap-3 pl-5 leading-relaxed">
        <li>
          Dans Pennylane, ouvrez{' '}
          <strong>Paramètres → Connectivité → Développeurs</strong>.
        </li>
        <li>
          Créez un token <strong>API V2</strong> avec ces droits :
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            {Object.values(SCOPE_LABELS).map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </li>
        <li>Copiez le token et collez-le ci-dessous.</li>
      </ol>

      <div className="flex flex-col gap-2">
        <label htmlFor="token" className="font-semibold">
          Token d’API Pennylane
        </label>
        {/* pasted, not typed: no autocompletion nor correction */}
        <input
          id="token"
          name="token"
          type="text"
          required
          value={token}
          onChange={(event) => setToken(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={refusal !== null}
          aria-describedby={refusal ? 'refusal' : undefined}
          className="rounded-xl border border-ink/20 bg-white px-4 py-3 font-mono text-sm focus:border-sage focus:outline-2 focus:outline-sage"
        />
        <p className="text-sm text-ink/70">
          Il est chiffré chez nous et ne sert qu’à envoyer vos justificatifs
          dans Pennylane.
        </p>
      </div>

      {refusal && (
        <div
          id="refusal"
          role="alert"
          className="flex flex-col gap-2 rounded-xl border-l-4 border-ink bg-ink/5 p-4"
        >
          {refusal.kind === 'invalid_token' && (
            <p>
              Pennylane ne reconnaît pas ce token. Vérifiez que vous l’avez
              copié en entier, ou créez-en un nouveau.
            </p>
          )}
          {refusal.kind === 'missing_scopes' && (
            <>
              <p>Il manque des droits à ce token :</p>
              <ul className="list-disc pl-5">
                {refusal.missingScopes.map((scope) => (
                  <li key={scope}>{SCOPE_LABELS[scope] ?? scope}</li>
                ))}
              </ul>
              <p>Créez-en un nouveau avec tous les droits ci-dessus.</p>
            </>
          )}
          {refusal.kind === 'pennylane_unavailable' && (
            <p>
              Pennylane ne répond pas pour le moment. Réessayez dans quelques
              minutes.
            </p>
          )}
          {refusal.kind === 'error' && (
            <p>Une erreur est survenue. Réessayez.</p>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isSending}
        className={`self-start ${BUTTON_CLASSES}`}
      >
        {isSending ? 'Connexion…' : 'Connecter'}
      </button>
    </form>
  );
}
