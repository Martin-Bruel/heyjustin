# Open questions and known gaps

Settle these before building on them; turn a settled point into a decision record.

## To decide

- **Does `MANUAL` count as a success?** The invoice is in Pennylane, only the
  bank matching is manual. Needed for statistics.
- **Duplicates:** postponed. Detection criterion to choose (same company,
  supplier, date and amount?) and whether `DUPLICATE` should keep a reference
  to the original ticket.
- **Files of final tickets:** the schema says files are deleted once a
  ticket is final; nothing does it yet.
- **Invoices issued by a platform on behalf of a third party** (Uber: "issued
  in the name and on behalf of DRIVELINK 16 by Uber B.V.", printing Uber's
  VAT number and Dutch registry number): legally the supplier is the
  driver's company (its SIREN, when printed), not Uber. Every ride has
  another driver: one new Pennylane supplier per ride. Many accountants
  group them under "Uber". To settle with an accountant, then apply it in
  the prompt or in the supplier matching. The bench expects the driver's
  company for now (2026-12-10).
- **Reaction failure:** reactions are sent at the end of a step only
  (decision 014); a failed one leaves the ticket saved with an outdated
  `displayedReaction`, never retried. A job resyncing them?

## Not built yet

- The reading bench (decision 030) has 9 receipts: to grow (blurry photos,
  several-rate receipts, platform invoices), and to run before changing the
  model, the provider or the prompt.
- AI cost is not reported: no `pricing` on the models (tokens are logged).
- Subscriptions will have to cap the AI tokens per company (or the number
  of receipts): ~0.003 to 0.005 $ per receipt with Large 4 at `low`,
  whatever the document, more with a long supplier list. A fixed cost per
  page (Mistral Document AI) is an option if it becomes an issue.
- Credit notes are rejected (decision 010), and so is a VAT rate that is
  not French or not printed (decision 016), and several rates without the
  VAT of each (decision 029).
- With `openai-compatible`, PDF support depends on the server: Mistral reads
  images and PDF, many local servers only images.
- Bank matching on several app instances: the job runs in memory, it would
  run once per instance (a Postgres advisory lock first).
- A failed import is not retried: the user sends the receipt again (and the
  AI reads it again).
- Supplier matching accuracy is not measured (only `supplierMatched` is
  logged): the bench sends no known suppliers; to add to it.
- Enrich new suppliers (improvement): Pennylane's web app finds a company
  in its directory and fills its identifiers (easyJet: VAT number…), its
  API v2 does not. Ours are created with the name and the identifiers read
  on the receipt only. Options: the API Recherche d'entreprises
  (recherche-entreprises.api.gouv.fr: free, French companies only, by name →
  SIREN/SIRET), keeping only unambiguous results (one match, same name or
  postcode); or check whether Pennylane enriches a supplier created with a
  `reg_no`.
- Channel selection per install (self-hosting).
- Stuck tickets recovery: a ticket left `RECEIVED` or `IMPORTING` after a
  restart is never resumed (the import is not safe to run again since
  decision 020: a resume would look the invoice up by `external_reference`).
- Ticket ids are UUID v4 (`randomUUID`), while Prisma defaults to v7.
- One user per company in the saas: a trial creates both (decision 033).
  Adding numbers (users) to an existing company, e.g. by an invitation
  code, is to design.
- A Pennylane token revoked after the connection (401): the user should be
  asked to connect again, possibly outside the WhatsApp 24-hour window
  (templates, which we avoid).
- The website before going live: a legal notice and a privacy policy
  (required in France, with the GDPR work of #7), a contact (also for
  Discord, named in the FAQ but without a trial), the price after the 10
  free invoices (#19; the landing page names none), the demo video (a
  drawn conversation meanwhile), and where it is hosted (#5).

## Product (later)

To validate with users before building.

- **Pricing** (saas edition). AI cost per receipt with Large 4 at `low`:
  ~0.003 to 0.005 €, ~0.01 € with 500 suppliers (the list is sent with each
  receipt). Ideas: independent 5 €/month for 100 receipts (yearly payment
  to absorb the fixed card fees); SMB 20 €/month capped at 2 500 is at a
  loss at the cap with many suppliers: lower the cap (1 000), raise the
  price, or price per employee. Sending the supplier list before the file
  would let Mistral cache it (cached input 10× cheaper, conditions to check).
- **Accounting firms**, likely the main customer: many client files, the
  Pennylane API closed to their clients' plans below Essentiel (decision
  033). A firm token reaches every company the firm manages: does it work on
  a Collaboratif company, and may a firm give it to us (asked to Pennylane,
  to test with a firm)? Dext already takes receipts over WhatsApp for firms.
  Invoices received in batches, no chatting with a bot
  per invoice. Priced per client file and per month, with volume tiers.
  Pennylane already has a collection email address and OCR: our value must
  be less review work. To ask 3 to 5 firms: how they receive invoices, what
  costs them time in Pennylane, what they would pay per file.
- **Batch inputs**, useful to everyone: an email address per company
  (inbound email service, one ticket per attachment; "one receipt per
  message" stays a messaging rule) and a web upload of several files.
- **Review by exception**: "safe" invoices go to Pennylane without a click
  (supplier matched by VAT number or SIREN, consistent amounts, known VAT
  rate), the others wait in a list validated in bulk. Needs a web app with
  authentication and an automatic validation in the lifecycle.
- **Complete invoices instead of refusing them**: receipts with a foreign VAT
  rate, or none printed (some tills), are refused today (decision 016). The
  rate could be derived from the VAT and the total (12.00 € of which 2.00 €
  VAT is 20 %), against the "never compute" rule, or the invoice imported
  incomplete for the accountant.
- **More reliable bank matching**: decision 022 (payment window, the
  supplier named in the label) covers invoices paid later and same-day ties.
  To weigh with `ticket.match.summary` on real use: the invoice number and
  `transaction_reference` (Pennylane matches transfers itself), a table of
  labels to suppliers, a small text model comparing the label and the
  supplier, transaction enrichment APIs (Plaid Enrich, Ntropy, Bud…), asking
  the user which transaction; and whether Pennylane sets
  `transaction.supplier` before a match on a real account.
