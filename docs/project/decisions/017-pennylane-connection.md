# 017: A Pennylane connection per company, the token never passed around

Date: 2026-11-30 · Status: superseded by [018](018-pennylane-injectable-services.md) · Amends [011](011-pennylane-api-token.md)

## Context

Since 011, each Pennylane call took the company's token: every service of
tickets read it first, checked it was there, then passed it to each call
(`matchTransaction(token, …)`). The same "not connected" handling was
written three times, and OAuth (refreshing a token) would have touched every
caller.

## Decision

- `PennylaneConnections.forCompany(companyId)` reads the company's token
  (through `companies`) and returns a `PennylaneConnection`: `account`,
  `suppliers`, `invoices`, `transactions`, bound to that token. Their methods
  take no token.
- No token: `PennylaneApiError('notConnected')`, handled like any Pennylane
  failure (the ticket fails with "Pennylane is not connected for this
  company").
- The place where a token is resolved: OAuth's refresh will go in
  `forCompany`, not in the callers.
- `withToken(token)` opens a connection from a token at hand (e2e tests on a
  sandbox, a token checked before it is stored).
- Not chosen: a token injected implicitly from the flow context (like the
  log context): hidden, and the matching job goes from company to company, a
  missed switch would call with another company's token.

## Consequences

- `pennylane` depends on `companies` (which depends on nothing): no cycle.
- One token read per company and per flow; the matching job reads it once
  per company and run.
