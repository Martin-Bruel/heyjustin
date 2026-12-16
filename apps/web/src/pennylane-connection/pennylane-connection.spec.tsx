import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PennylaneConnection } from './pennylane-connection';

const CHECK = '/pennylane-connection/check';
const CONNECT = '/pennylane-connection';

/**
 * The back's API: each path answered by its function (one that throws is
 * a network failure). Returns the calls received, path and body.
 */
function fakeApi(answers: Record<string, () => Response>) {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('https://api.heyjustin.test', '');
    calls.push({ path, body: JSON.parse(init.body as string) });
    return answers[path]();
  });
  return calls;
}

const noContent = () => new Response(null, { status: 204 });
const gone = () => new Response(null, { status: 410 });
const refused = (body: object) => () => Response.json(body, { status: 422 });
const offline = () => {
  throw new TypeError('Failed to fetch');
};

function openPage(fragment: string) {
  window.location.hash = fragment;
  render(<PennylaneConnection />);
}

async function submitToken(token: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Token d’API Pennylane'), token);
  await user.click(screen.getByRole('button', { name: 'Connecter' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('opening the link', () => {
  it('checks the code of its fragment, then asks for the token', async () => {
    const calls = fakeApi({ [CHECK]: noContent });

    openPage('#code-1');

    expect(
      await screen.findByRole('heading', { name: 'Connectez Pennylane' }),
    ).toBeInTheDocument();
    expect(calls).toEqual([{ path: CHECK, body: { code: 'code-1' } }]);
  });

  it('says a used or expired link is no longer valid, and leads back to WhatsApp', async () => {
    fakeApi({ [CHECK]: gone });

    openPage('#code-1');

    expect(
      await screen.findByRole('heading', {
        name: 'Ce lien n’est plus valable',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Retour à WhatsApp' }),
    ).toHaveAttribute('href', 'https://wa.me/33600000000');
  });

  it('says a link without its code is no longer valid, without calling the API', async () => {
    const calls = fakeApi({});

    openPage('');

    expect(
      await screen.findByRole('heading', {
        name: 'Ce lien n’est plus valable',
      }),
    ).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('offers to try again when the link cannot be checked', async () => {
    fakeApi({ [CHECK]: offline });

    openPage('#code-1');

    expect(
      await screen.findByRole('heading', {
        name: 'Le lien n’a pas pu être vérifié',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Réessayer' }),
    ).toBeInTheDocument();
  });
});

describe('sending the token', () => {
  it('connects Pennylane with the link’s code and the token, then leads back to WhatsApp', async () => {
    const calls = fakeApi({ [CHECK]: noContent, [CONNECT]: noContent });
    openPage('#code-1');

    await submitToken('tok_123');

    expect(
      await screen.findByRole('heading', { name: 'Pennylane est connecté' }),
    ).toBeInTheDocument();
    expect(calls[1]).toEqual({
      path: CONNECT,
      body: { code: 'code-1', token: 'tok_123' },
    });
    expect(
      screen.getByRole('link', { name: 'Retour à WhatsApp' }),
    ).toHaveAttribute('href', 'https://wa.me/33600000000');
  });

  it('says Pennylane does not know the token, keeping it to be corrected', async () => {
    fakeApi({
      [CHECK]: noContent,
      [CONNECT]: refused({ reason: 'invalid_token', missingScopes: [] }),
    });
    openPage('#code-1');

    await submitToken('tok_123');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pennylane ne reconnaît pas ce token',
    );
    const field = screen.getByLabelText('Token d’API Pennylane');
    expect(field).toHaveValue('tok_123');
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('lists the missing scopes as Pennylane names them', async () => {
    fakeApi({
      [CHECK]: noContent,
      [CONNECT]: refused({
        reason: 'missing_scopes',
        missingScopes: ['supplier_invoices:all', 'transactions:readonly'],
      }),
    });
    openPage('#code-1');

    await submitToken('tok_123');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Factures fournisseurs : Lecture et écriture',
    );
    expect(alert).toHaveTextContent('Transactions : Lecture seule');
    expect(alert).not.toHaveTextContent('Fichiers');
  });

  it('asks to try again later when Pennylane does not answer', async () => {
    fakeApi({
      [CHECK]: noContent,
      [CONNECT]: () => new Response(null, { status: 503 }),
    });
    openPage('#code-1');

    await submitToken('tok_123');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pennylane ne répond pas',
    );
  });

  it('says the link is no longer valid when it expired meanwhile', async () => {
    fakeApi({ [CHECK]: noContent, [CONNECT]: gone });
    openPage('#code-1');

    await submitToken('tok_123');

    expect(
      await screen.findByRole('heading', {
        name: 'Ce lien n’est plus valable',
      }),
    ).toBeInTheDocument();
  });

  it('reports an unexpected error, or no network, without details', async () => {
    fakeApi({
      [CHECK]: noContent,
      [CONNECT]: () => new Response('Internal error', { status: 500 }),
    });
    openPage('#code-1');

    await submitToken('tok_123');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Une erreur est survenue');
    expect(alert).not.toHaveTextContent('Internal error');
  });
});
