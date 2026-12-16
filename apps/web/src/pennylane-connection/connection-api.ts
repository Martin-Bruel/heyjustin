/**
 * The back's connection API (apps/back, decision 034), called from the
 * browser: its CORS allows this site only. Each function returns what the
 * page shows, one outcome per answer; a network failure is one of them.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type LinkCheck = 'usable' | 'expired' | 'unavailable';

/**
 * 204: the link is usable; 410: used, expired or unknown. Without a code
 * (a link cut short), expired without asking.
 */
export async function checkConnectionLink(code: string): Promise<LinkCheck> {
  if (!code) return 'expired';
  try {
    const response = await fetch(`${API_URL}/pennylane-connection/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (response.ok) return 'usable';
    return response.status === 410 ? 'expired' : 'unavailable';
  } catch {
    // offline, or the API unreachable
    return 'unavailable';
  }
}

export type ConnectionOutcome =
  | { kind: 'connected' }
  | { kind: 'expired' }
  | { kind: 'invalid_token' }
  | { kind: 'missing_scopes'; missingScopes: string[] }
  | { kind: 'pennylane_unavailable' }
  | { kind: 'error' };

/** The body of a 422: why Pennylane's answer refuses the token. */
type TokenRefusal =
  | { reason: 'invalid_token' }
  | { reason: 'missing_scopes'; missingScopes: string[] };

/**
 * 204: connected; 410: the link is no longer usable; 422: the token is
 * refused; 503: Pennylane does not answer.
 */
export async function connectPennylane(
  code: string,
  token: string,
): Promise<ConnectionOutcome> {
  try {
    const response = await fetch(`${API_URL}/pennylane-connection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, token }),
    });
    if (response.ok) return { kind: 'connected' };
    if (response.status === 410) return { kind: 'expired' };
    if (response.status === 503) return { kind: 'pennylane_unavailable' };
    if (response.status !== 422) return { kind: 'error' };
    const refusal = (await response.json()) as TokenRefusal;
    return refusal.reason === 'missing_scopes'
      ? { kind: 'missing_scopes', missingScopes: refusal.missingScopes }
      : { kind: 'invalid_token' };
  } catch {
    // offline, or the API unreachable
    return { kind: 'error' };
  }
}
