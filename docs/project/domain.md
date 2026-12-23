# Domain

## What the product does

Employees of a company send photos or PDFs of their receipts to a bot on a
messaging app. The bot reads the receipt with AI, asks the employee to
validate the recap, imports the invoice into Pennylane (the company's
accounting software), then follows its matching with a bank transaction. The
employee sees the progress through a reaction on their message.

## Vocabulary

| Term | Meaning |
|---|---|
| **Company** | A customer of the product, with its Pennylane account. |
| **Trial** | In the saas edition, a company and its user created by the first message of an unknown WhatsApp number: the number is the account ([decision 033](decisions/033-whatsapp-trial.md)). Pennylane is connected later. |
| **User** | An employee sending receipts. Belongs to one company, talks to us on **exactly one channel**, in **one language** (`fr` by default, or `en`). |
| **Channel** | The messaging app (`WHATSAPP`, `DISCORD`). Owned by the `messaging` module. |
| **External id** | The user on their channel: phone number on WhatsApp (`33612345678`), user id on Discord. |
| **Ticket** | One receipt sent by a user, followed from reception to accounting. |
| **Source message** | The user's message carrying the receipt: channel + message id. Idempotency key, target of reactions and replies. |
| **Invoice details** | What the ticket's supplier invoice is made of (`InvoiceDetails`), recorded once from the reading of the receipt ([decision 019](decisions/019-invoice-details-owned-by-tickets.md)): the supplier the invoice goes to (the existing one as Pennylane has it, or a new one as read: name, VAT number, SIREN), date, total (VAT included) and VAT in cents, one VAT line per rate (rate in basis points, base and VAT in cents, adding up to the totals: [decision 029](decisions/029-several-vat-rates.md); negative for a discount, an exempt line at 0: [decision 037](decisions/037-exempt-and-negative-vat-lines.md)), currency. Owned by the `tickets` module; `receipts` only gives the reading result (`Extraction`). |
| **Recap** | The message showing the invoice details, with *Validate* / *Cancel* buttons. A misread is corrected by cancelling and sending the receipt again with a hint as its caption ([decision 031](decisions/031-caption-as-hint.md)). |
| **Preview** | Before the company connects Pennylane: what was read of a receipt, without buttons, with the connection link ([decision 034](decisions/034-first-receipt-preview.md)). |
| **Connection link** | A one-time link to the web page where a company pastes its Pennylane token, valid until 23 hours after the receipt it came with. The token never goes through the conversation. |
| **Reaction** | The emoji put on the source message to show the ticket progress. |

User-facing texts are in each user's language (`User.language`, French by
default, [decision 025](decisions/025-user-language.md)): French addressing
the user as "tu" ([decision 036](decisions/036-tu-in-french.md), `fr-FR`
formats), or English (`en-GB`, day-first dates).
Each message holds its texts, every language side by side
([decision 027](decisions/027-texts-beside-their-message.md)).

## Ticket lifecycle

```
RECEIVED ──recordInvoiceDetails──▶ AWAITING_VALIDATION ──startImport──▶ IMPORTING ──recordPennylaneImport──▶ PENDING_MATCH
  │  ▲                                │                                   │                                   │
  │  └─restartReading─┐               ├──cancel──▶ CANCELLED              │                                   ├──matchTransaction──▶ MATCHED
  ├──awaitConnection──▶ AWAITING_CONNECTION                               │                                   └──requireManualMatching──▶ MANUAL
  ├──markAsDuplicate──▶ DUPLICATE      │                                   │
  └──fail──▶ FAILED ◀─────────────────┴───────────────────────────────────┘ (fail, also from AWAITING_CONNECTION)
```

| Status | Meaning | Data | Reaction |
|---|---|---|---|
| `RECEIVED` | File stored, reading in progress | whether received before the company connected Pennylane (then its user's waiting receipt) | — ("is typing…") |
| `AWAITING_CONNECTION` | Read before the company connected Pennylane, preview sent with the connection link; read again once connected ([decision 034](decisions/034-first-receipt-preview.md)) | invoice details as read without the suppliers (never imported) | — (the preview) |
| `AWAITING_VALIDATION` | Recap sent, waiting for the user | invoice details | — (the recap) |
| `IMPORTING` | Validated, Pennylane import in progress | invoice details, Pennylane supplier id once it exists | — (the recap) |
| `PENDING_MATCH` | Imported in Pennylane, bank transaction not there yet | invoice details, Pennylane supplier + invoice ids | 📥 |
| `MATCHED` | Matched with a bank transaction (final; which one, Pennylane keeps) | invoice details, Pennylane ids | 📥 (the matching is never shown) |
| `MANUAL` | Imported, the bank match left to the accountant, by hand in Pennylane (final; not to be sent again) | invoice details, Pennylane ids, error code (`TICKET_INVOICE_NOT_IN_PENNYLANE` or `TICKET_NO_MATCH_IN_TIME`) | 📥 (the matching is never shown) |
| `FAILED` | Processing failed, the user must send it again (final) | error code (such as `RECEIPT_CREDIT_NOTE` or `PENNYLANE_UNAVAILABLE`, its text shown to the user, [decision 025](decisions/025-user-language.md)), invoice details if it got that far | ❌ |
| `CANCELLED` | The user rejected the recap (final) | invoice details | 🚫 |
| `DUPLICATE` | Already sent before (final) | — | 🔁 |

Source of truth in code: `tickets/models/ticket-state.ts` (data per status),
`ticket-transitions.ts` (allowed transitions), `reaction.ts` (reaction per status).
No reaction before the import: the conversation shows the progress
([decision 014](decisions/014-no-reaction-before-import.md)).

## Receiving a receipt (implemented)

1. A user sends a message on their channel. `messaging` normalizes it.
2. `users` identifies the sender from (channel, external id); unknown senders
   are dropped there. In the saas edition, an unknown WhatsApp number is
   handed to `onboarding` first, which starts a trial (a company of its own
   and its user; a message without a file gets a welcome), then the message
   goes on ([decision 033](decisions/033-whatsapp-trial.md)).
3. `tickets` keeps messages with exactly one file, of a type the AI reads
   and Pennylane accepts (PDF, JPEG, PNG, GIF). Several files, whatever
   their types: none is processed, the user is asked to send one receipt per
   message. Another type (HEIC, WebP, a text…): the user is asked for a
   JPEG, PNG or PDF. No file: ignored.
4. The file is downloaded, the ticket is created `RECEIVED` with its file;
   the user sees "is typing…" until the recap (best-effort).
5. `receipts` lists the company's Pennylane suppliers (Pennylane down →
   `FAILED`, ❌). No token yet (a trial): read without them, the supplier
   as printed, and a preview instead of the recap (see *Before Pennylane is
   connected*).
6. Reading, one AI call with the file, the message's caption as a hint
   (the supplier's name on a blurry photo,
   [decision 031](decisions/031-caption-as-hint.md)) and the suppliers
   ([decision 010](decisions/010-ai-extraction.md)); the receipt is attached
   to an existing supplier or marked as new
   ([decision 012](decisions/012-supplier-matching.md)): success → the
   ticket records its invoice details, `AWAITING_VALIDATION`, and the recap is
   sent as a reply (never rewritten, [decision 023](decisions/023-conversation-without-follow-up.md)); failure or
   rejection, or a recap that cannot be sent (the ticket could never be
   answered) → `FAILED` with its error code, told as a reply (which also ends
   "is typing…"), then ❌ is shown.

Rejected for now: a VAT rate that is not French or not printed (the invoice
would be imported incomplete, [decision 016](decisions/016-bank-matching.md)),
credit notes and refunds, several VAT rates without the VAT of each
([decision 029](decisions/029-several-vat-rates.md)), several receipts in
one document, missing or unreadable fields.

A message already turned into a ticket (same source message) is ignored,
before its file is downloaded. The replies to a rejected message (several
files, unsupported type) are best-effort, like every message but the recap.

## Before Pennylane is connected (implemented)

[Decision 034](decisions/034-first-receipt-preview.md). In the saas edition,
a trial's company has no Pennylane token yet
([decision 033](decisions/033-whatsapp-trial.md)):

1. A receipt is read without the suppliers; the ticket keeps what was read,
   `AWAITING_CONNECTION`, and the user gets a preview with a connection
   link (the preview that cannot be sent → `FAILED`, as the recap). The link
   expires 23 hours after the receipt: the recap that follows the
   connection is always sent within WhatsApp's 24-hour window, never as a
   template.
2. One receipt waits per user, from its reception (while it is read, then
   `AWAITING_CONNECTION`). Another receipt meanwhile is ignored: neither
   read nor answered, and not downloaded unless sent at the same time (the
   database keeps one: `Ticket.connectionWaitUserId` is unique). Once the
   link expired, the waiting ticket ends `FAILED`
   (`TICKET_CONNECTION_EXPIRED`, ❌) and the new receipt goes through step 1.
3. The connection page (`apps/web`, `/connexion-pennylane`, the link's code
   in its fragment, so never sent to the web server) checks the link (`POST
   /pennylane-connection/check`: 204, or 410 when used, expired or unknown:
   the page asks to send the receipt again on WhatsApp), shows how to create
   the token (Pennylane's settings → Connectivité → Développeurs, an API V2
   token with Fichiers, Factures fournisseurs and Fournisseurs in read and
   write, Transactions read only), then sends it (`POST
   /pennylane-connection`). The token is checked
   against Pennylane before it is stored
   ([decision 011](decisions/011-pennylane-api-token.md)): refused → 422
   (`invalid_token`, or `missing_scopes` with them), the link still usable;
   Pennylane down → 503. Accepted → stored encrypted with the company's name
   from Pennylane, the link used, 204: the page leads back to WhatsApp.
4. `onboarding` announces the connection (`PENNYLANE_CONNECTED`, an
   in-process event); `tickets` handles it as it would a received message:
   the company's waiting receipt is read again with its suppliers (back to
   `RECEIVED`, once), and gets the usual recap.

Only the SHA-256 of a link's code is stored. The self-hosted edition has
no trial and no page to connect from: its only company gets its token at
startup (`PENNYLANE_API_TOKEN`), so its receipts are always read connected.

## The website (implemented)

`apps/web`: a static Next.js site, in French, in the brand of
[`docs/brand`](../brand/README.md), for the saas edition
([decision 033](decisions/033-whatsapp-trial.md)).

- `/`, the landing page: every button and the QR code open
  the WhatsApp conversation with Justin, "Hey Justin !" prefilled; that
  first message starts the trial. For Pennylane Essentiel customers (its
  API); the others are pointed to their accountant.
- `/connexion-pennylane`, the connection page above, not indexed.

## Validating a receipt (implemented)

[Decision 013](decisions/013-pennylane-import.md).

1. The user clicks *Validate* or *Cancel* on the recap. `messaging`
   acknowledges the click and normalizes it, `users` identifies the sender.
2. `tickets` ignores a click on another user's ticket, or on a ticket no
   longer `AWAITING_VALIDATION` (the new status is saved only if it still is:
   a double click imports once).
3. *Cancel* → `CANCELLED`, 🚫.
4. *Validate* → `IMPORTING`, then:
   the supplier is created in Pennylane if new, the file is uploaded, the
   supplier invoice is imported with the ticket id as `external_reference`
   (refused twice by Pennylane); an import cut halfway is not resumed
   ([decision 020](decisions/020-import-runs-once.md)). Success → `PENDING_MATCH`, 📥;
   failure → `FAILED` with the reason, ❌ only.

No message after the recap, and the recap is never rewritten: its buttons
stay, a later click is ignored silently
([decision 023](decisions/023-conversation-without-follow-up.md)).

## Following the bank match (implemented)

Decisions [016](decisions/016-bank-matching.md) and
[022](decisions/022-bank-matching-window-and-supplier-label.md). Every 3 hours
(`TicketMatchingJob`), company by company (`MatchTicketsService.matchCompany`),
silently: Pennylane and the database only, nothing to the user
([decision 023](decisions/023-conversation-without-follow-up.md)):

1. The company's `PENDING_MATCH` tickets and their Pennylane invoices are
   read, then sorted into three groups:
   - **already matched**: the invoice is reconciled in Pennylane (by the
     accountant, or Pennylane itself) → `MATCHED`;
   - **out of scope**: the invoice was deleted or archived in Pennylane, or
     10 days passed since its due date (or its import, when later) →
     `MANUAL` with that error code;
   - **awaiting a match**: the others.
2. For those awaiting a match, the transactions of their payment windows
   (3 days before the issue date to 10 days after the due date) are listed.
   A ticket's candidates are the debits of exactly its total, not matched
   yet; it picks the single one whose label names its supplier, else the
   single one of its due date (the issue date for a receipt paid at once).
   A pick no other ticket contests → matched
   through the API, `MATCHED`. Otherwise the ticket waits for the next
   run.

## Asking for a summary (implemented)

[Decision 023](decisions/023-conversation-without-follow-up.md). Nothing is
sent after the recap: the user sends `summary` and gets, as a reply, every
change of their tickets since their last summary (30 days at most), grouped
by what became of them (matched, to be matched by the accountant, waiting
for the payment, not imported, waiting for the validation). "Not imported"
lists only the imports that failed: a ticket records `validatedAt` when its
recap is validated, and a failure before it was told at once
([decision 035](decisions/035-summary-failures-after-validation.md)). The
recap ends with a line naming the command.
Before the company connects Pennylane (a trial,
[decision 033](decisions/033-whatsapp-trial.md)), the command is ignored like
any other text.

## Modules

```
src/
├── messaging/   # generic transport: gateway + one strategy per app (discord/). Owns Channel.
├── users/       # users, their channel and language; identifies senders (UserMessagesService)
├── onboarding/  # saas only: an unknown WhatsApp number starts a trial (company + user); connection links and the API of the page connecting Pennylane
├── companies/   # companies and their secrets (Pennylane token, encrypted)
├── tickets/     # the ticket lifecycle and its InvoiceDetails, from reception to the bank match
├── receipts/    # what a receipt is and how it is read: schema, prompt, rules. Gives an Extraction (a result).
├── ai/          # language models (@nestjs/ai): provider by config, generic document reading, no business
├── pennylane/   # Pennylane API v2: injectable services (suppliers, invoices, transactions), called with the company id; no business
├── i18n/        # the languages we write to users in, their value formats; no Nest module
├── logging/     # JSON logger, per-flow log context
└── prisma/      # database client
```

Dependencies: `tickets → users → messaging`, `tickets → onboarding` (saas
only, for the connection links), `onboarding → users`,
`onboarding → messaging`, `onboarding → companies`,
`onboarding → pennylane`, `users → i18n`, `tickets → i18n`,
`tickets → receipts → ai`, `tickets → receipts → pennylane → companies`,
`tickets → pennylane`, `tickets → companies`, everyone → `prisma`. A module
that must reach one depending on it subscribes it with a callback
(`onUnknownSender`) or announces an event it listens to
(`PENNYLANE_CONNECTED`): no cycle. Each module exposes its public API in
`index.ts`.

## Channels

| Channel | Inbound | Status |
|---|---|---|
| Discord | Bot connected to the Discord Gateway (websocket), direct messages | Implemented |
| WhatsApp | Meta webhook (HTTP, signature guard), one media per message ([028](decisions/028-whatsapp-channel.md)) | Implemented, answers only |

## Environment

Every variable is listed and explained in
[`apps/back/.env.example`](../../apps/back/.env.example); copy it to `.env`.
Each module validates its own variables at startup. Messaging channels are
loaded only when configured (at least one is required).

`HEYJUSTIN_EDITION` picks the edition ([decision 015](decisions/015-editions.md)):
`self-hosted` (default, the open-source app: AI provider and model chosen
with `AI_PROVIDER` and `AI_EXTRACTION_MODEL`, at the model's default
reasoning; `PENNYLANE_API_TOKEN` creates a default company,
[decision 011](decisions/011-pennylane-api-token.md)) or `saas` (our
service: Mistral Small at its default reasoning, fixed in code
([decision 030](decisions/030-small-reads-first.md)); those variables
are refused). Pennylane tokens are per company, stored encrypted with
`SECRETS_ENCRYPTION_KEY`. In saas, `WEB_URL` (the web app) builds the
connection links and is the only origin CORS allows.

The website's variables (the API's URL, Justin's WhatsApp number) are in
[`apps/web/.env.example`](../../apps/web/.env.example): written into the
pages at build time, checked by `next build`.
