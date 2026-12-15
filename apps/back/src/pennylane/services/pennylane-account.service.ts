import type { PennylaneAccountInfo } from '../models/pennylane-account-info.js';
import { Injectable } from '@nestjs/common';
import { PennylaneClient } from '../pennylane.client.js';
import type { PennylaneMeBody } from '../models/pennylane-api.types.js';

/** Scopes the integration needs: read and write on these resources. */
export const REQUIRED_SCOPES = [
  'suppliers:all',
  'file_attachments:all',
  'supplier_invoices:all',
  'transactions:readonly',
] as const;

/**
 * What a token gives access to, to check it before storing it. Unlike the
 * other services, it takes the token, not a company: it is not stored yet.
 */
@Injectable()
export class PennylaneAccountService {
  constructor(private readonly pennylaneClient: PennylaneClient) {}

  /** An invalid token: a PennylaneUnauthorizedError. */
  async whoAmI(token: string): Promise<PennylaneAccountInfo> {
    const me = await this.pennylaneClient.requestWithToken<PennylaneMeBody>(
      token,
      { method: 'GET', path: '/me' },
    );
    return {
      companyId: me.company.id,
      companyName: me.company.name,
      scopes: me.scopes ?? null,
    };
  }

  /**
   * Required scopes the account lacks (`transactions:all` covers
   * `:readonly`); `null` when Pennylane does not list the scopes: unknown,
   * not "none missing".
   */
  static missingScopes(account: PennylaneAccountInfo): string[] | null {
    const { scopes } = account;
    if (scopes === null) return null;
    return REQUIRED_SCOPES.filter((scope) => {
      const resource = scope.split(':')[0];
      return !scopes.includes(scope) && !scopes.includes(`${resource}:all`);
    });
  }
}
