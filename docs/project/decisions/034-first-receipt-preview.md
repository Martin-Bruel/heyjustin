# 034: The receipt before Pennylane is a preview, read again once connected

Date: 2026-12-15 · Status: accepted · Supersedes the first receipt before
the connection of [033](033-whatsapp-trial.md) (Validate without a token
sends the link, the receipt is imported once connected) · Issues #17, #18

## Context

Decision 033 reads a trial's first receipt before Pennylane is connected,
then sends the token page link when the user validates the recap, and
imports the receipt once the token is saved. Building it showed:

- Without a token, the reading has none of the company's Pennylane
  suppliers: every supplier is shown as new, and imported as is, an
  existing one is created twice. Finding it again at the import (by VAT
  number or SIREN, a second listing of the suppliers) was built in #17,
  then dropped: a step in the usual import for one receipt per company,
  and never by the name.
- A click on Validate before the connection must wait for it; reading the
  receipt again after a validation could import what the user did not see.
- WhatsApp lets us write freely only within 24 hours of the user's last
  message; after that, only templates approved by Meta, which we do not
  want.

## Decision

- **A preview, without buttons.** For a company without a token, the
  receipt is read without suppliers and the user gets a preview of what
  was read (supplier as printed, date, amounts, VAT; neither "new" nor
  "existing"), with the one-time link to the token page. Nothing to
  validate yet.
- **Read again once connected.** When the token is saved, the waiting
  receipt goes through the usual flow: read with the company's suppliers,
  the recap with its buttons, the import on Validate. The user validates
  once, exactly what is imported. A second AI reading for that receipt
  (about 0.06 cent).
- **The link expires 23 hours after the receipt**, before the WhatsApp
  window (24 hours from the user's message) closes: the recap that follows
  the connection is always sent freely, never as a template. With an
  expired link, the page asks to send the receipt again on WhatsApp: that
  reopens the window and brings a new preview with a new link.
- **One receipt waiting per user.** Another receipt while one waits, being
  read or with its link still valid, is ignored: nothing is sent, not even
  the link again (several photos sent at once would get as many messages).
  Once the link expired, a new receipt replaces the waiting one, which
  ends. (A trial is one user, one company: adding numbers to a company is
  another subject.)

## Consequences

- The import and the reading with a token are unchanged.
- A new ticket status, waiting for the connection (the file and what was
  read kept, never imported), which goes back to the reading once
  connected: the new reading replaces it.
- The link expires with the waiting ticket, and connects its company.
- The database holds the one waiting receipt of a user (a unique column),
  from its reception: receipts sent at the same time cannot all wait.
- Self-hosted: no trial and no page to connect from; its only company gets
  its token at startup (`PENNYLANE_API_TOKEN`), so it is always connected.
- `summary` stays ignored before the connection: there is nothing imported
  to tell.
