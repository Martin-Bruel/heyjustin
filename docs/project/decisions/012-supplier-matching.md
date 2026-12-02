# 012: The receipt is attached to a Pennylane supplier before the recap

Date: 2026-11-25 · Status: accepted

## Context

The supplier printed on a receipt ("easyJet Airline Company Limited") rarely
has the exact name of the company's supplier in Pennylane ("easyJet").
Creating a supplier per spelling would split the accounting.

## Decision

- **Before the recap**, so the user validates the supplier too: the recap
  shows `easyJet (existing in Pennylane)` or `<printed name> (new in Pennylane)`.
- **In the extraction call**: the company's suppliers, listed by
  `ReceiptReaderService` itself (2026-12-01: the one deciding the supplier
  fetches the candidates), are sent with the receipt (`id | name | VAT number | SIREN`, ~15 tokens each), and the model
  answers `matchedSupplierId`. One AI call, no second model. Above 1000
  suppliers only the 1000 oldest are sent (cost, reliability; 2026-12-01,
  before: none).
- **The AI reports, the code decides** (`ReceiptReaderService.read`):
  1. the supplier with the VAT number printed on the receipt, whatever the
     AI chose (and works without the list);
  2. otherwise the supplier with the printed SIREN;
  3. otherwise the AI's choice (it compares the names), only if it is an id
     that was sent and the receipt does not print the VAT number or SIREN of
     another company (two franchisees of one brand);
  4. otherwise a new supplier.

  Duplicates in Pennylane sharing an identifier: the oldest (smallest id,
  first created) wins (2026-11-30; before, a shared identifier decided
  nothing).
- **Identifiers read on the receipt**: the supplier's VAT number and SIREN
  (from a SIRET, its first 9 digits; from a French VAT number, its last 9).
  Normalized by the AI: the reading schema imposes their format (a regex
  pattern); an answer in another format becomes `null`, the receipt is
  still read. The company's suppliers are normalized once by the code
  (`ReceiptReaderService.normalizeSupplierIdentifiers`): Pennylane keeps identifiers as typed. Every
  comparison is then an equality. They are sent to Pennylane at
  creation only when read: Pennylane requires only the name, and no lookup
  is made elsewhere (a SIREN found by name could be the wrong company).
- **No mapping table**: the suppliers are listed from Pennylane at each
  receipt (1 request per 100 suppliers).
- Without a Pennylane token, or when the list cannot be loaded, the ticket
  fails before the AI call: without the list a known supplier would be
  created again.

## Consequences

- Each receipt costs a few Pennylane requests and more input tokens (~0.005 $
  for 500 suppliers with Mistral Large 4).
- Most receipts (tickets de caisse) print no identifier: the match then
  rests on the AI, checked by the user on the recap.
- The extraction, then the ticket's invoice details (decision 019), hold the
  supplier the invoice goes to, decided once at the reading and never
  changed (2026-12-01): the existing one as Pennylane has
  it (`pennylaneId`, name, VAT number, SIREN), or a new one as read on the
  receipt (`pennylaneId: null`), created at the import. A supplier created
  between the reading and the import (the same merchant sent twice) is
  created twice: accepted.
