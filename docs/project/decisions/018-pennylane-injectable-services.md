# 018: Injectable Pennylane services, called with the company id

Date: 2026-12-01 · Status: accepted · Supersedes [017](017-pennylane-connection.md)

## Context

017 gave each company a `PennylaneConnection` (`forCompany(companyId)`),
its services bound to the token. They could not be Nest providers: built
per company, they were never injected, and callers carried the connection
from function to function.

NestJS offers three ways to call an API with the credentials of one tenant
among several:

- singleton services, the tenant id passed to each call, the credentials
  resolved in one place: the common way, the same for an HTTP request, an
  event or a scheduled job (Stripe Connect passes `stripeAccount` per call);
- durable providers (`ContextIdStrategy`): one instance per tenant, from an
  HTTP request; our flows are Discord events and a cron, without one;
- the tenant in the async context (`nestjs-cls`): implicit, and a job going
  from company to company could call with another one's token.

## Decision

- `PennylaneAccountService`, `PennylaneSuppliersService`,
  `PennylaneInvoicesService`, `PennylaneTransactionsService`: `@Injectable()`
  singletons, exported by `PennylaneModule`. Every method takes the
  `companyId` first: `matchTransaction(companyId, invoiceId, transactionId)`.
- `PennylaneClient.request(companyId, …)` reads the company's token
  (`CompanyRepository`, decrypted) before the call: the one place where a
  token is resolved, where OAuth will refresh it. No token:
  `PennylaneApiError('notConnected')`.
- Their types live in `pennylane/models/` (one file per concept, the raw API
  bodies in `pennylane-api.types.ts`).
- Tests: a fake per service; e2e tests replace `CompanyRepository` with the
  sandbox token (`overrideProvider`), without a database.

## Consequences

- One token read (a primary key lookup and a decryption) per Pennylane call,
  instead of one per flow: negligible next to the HTTP call; a cache can come
  later.
- `PennylaneConnection` and `PennylaneConnections` are gone.
