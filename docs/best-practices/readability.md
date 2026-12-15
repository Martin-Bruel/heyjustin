# Readability

Code is read far more than written: a reader must see at a glance what a
function does, and what each variable holds.

## One responsibility per function

- A function **reads**, **decides** or **writes**, not two of them. Reading
  gathers data (repository, API); deciding is a pure function of that data;
  writing changes state (save, API call, message).
- The entry point of a use case **reads like its algorithm**: a few lines
  calling well-named steps, each group of data handled its own way.

```ts
async matchCompany(companyId: string): Promise<void> {
  const tickets = await this.ticketRepository.findPendingMatch(companyId);
  const invoiceStatuses = await this.pennylaneInvoicesService.findInvoiceStatusByIds(companyId, tickets.map((ticket) => ticket.pennylaneInvoiceId));

  const { alreadyMatched, outOfScope, awaitingMatch } = sortTickets(tickets, invoiceStatuses, now);

  await this.recordAlreadyMatched(companyId, alreadyMatched);
  await this.recordOutOfScope(outOfScope);
  await this.matchAwaitingTickets(companyId, awaitingMatch);
}
```

- Not: one `recordMatchedElsewhere()` that reads Pennylane, writes the
  matched tickets **and** returns the others to the caller. Its name tells
  one thing, it does three; the caller cannot see the groups.
- **The name tells everything the function does.** If it cannot, split:
  `recordExtraction()` that also sent the recap became a transition
  (`recordInvoiceDetails()`), a save, then `requestValidation()`, all
  called by the orchestrator.
- **A reading step never changes state.** `loadKnownSuppliers()` that
  marked the ticket FAILED on error now returns the suppliers or throws;
  the caller decides what a failure does.
- **A step that may fail throws; the caller catches around that step
  only.** `readReceipt()` throws; `extract()` wraps just the reading in a
  `try`, so an error while saving or sending the recap is not taken for a
  failed reading. No `{ value } | { failureReason }` object in between.
- **No function that adds nothing.** A wrapper around another function
  (`tryToReadReceipt()` calling `readReceipt()`), or a one-line comparison
  (`isAnotherIdentifier(a, b)`), is inlined. Name the value instead:
  `const printedVatNumberIsAnother = …`.
- **No private method for a single action used once.** A private method
  called from one place that does one thing (one call, with its
  `try`/`catch`) is inlined into its caller, a comment naming the step:
  `sendWelcome(user)`, which only sent a message best-effort, is the `try`
  around `messagingGateway.send()` in `StartTrialService.start()`. A
  function earns its place when it is reused, or holds a step of several
  actions or a decision that would drown the algorithm (`matchSupplier`,
  `sortTickets`).
- **The exception: business orchestrators** (`extract`, `import`,
  `matchCompany`, a message handler) pilot a use case step by step. They
  stay short and call single-purpose steps.
- **Why:** each step is understood, tested and changed alone; the decision
  (`sortTickets`) is a pure function tested without fakes.

## Names say what the value is

- Name a variable after **what it holds**, in full: `pennylaneInfo` for a
  `PennylaneInfo`, not `pennylane` (the module? the client? the company?). Same rule as injected dependencies
  ([dependencies.md](dependencies.md#naming-injected-dependencies)).
- Test doubles say so: `pennylaneFake`, `discordStrategy` recording what was
  sent; an options object is `xxxOptions`.
- Collections are plural (`tickets`, `invoiceStatuses`), a lookup says its
  key (`invoiceStatusById`, `transactionIdByTicketId`), booleans read as a
  question (`isPendingMatch()`, `isRunning`, `reconciled`).
- A value says what it is, not where it comes from: `statusBefore`, not
  `from`; `receiptAttachment`, not `receipt` (it is not read yet);
  `moneyFormat` for an `Intl.NumberFormat`, not `money`.
- A variable never takes the name of a function in scope (`fits`).
- Functions start with a verb that tells the effect: `find…`/`list…` read,
  `sort…`/`decide…` compute, `record…`/`save…`/`match…` write, `try…` may do
  nothing.
- The verb also tells what comes back: `find…` may return `null` (a
  repository), `get…` returns the thing or throws, `check…` verifies and
  returns nothing. A function returning a link is a `getConnectionLink()`,
  not a `checkLink()`.
- **Return the whole object; the caller takes what it needs.** `const link
  = await this.getConnectionLink(code)`, then `link.companyId`: the reader
  sees a link fetched, then its company. Not `const companyId = await
  this.checkLink(code)`: what is fetched, judged and returned cannot be read
  at the call.
- No abbreviations (`tx`, `inv`, `cfg`) outside a one-line callback.
- **Why:** at every use the reader knows the type and the role of a value
  without going back to its declaration.
