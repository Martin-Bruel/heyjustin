# 031: The sender's caption as a hint, instead of reading again with Large

Date: 2026-12-10 · Status: accepted · Supersedes the Large reading again on
request of [030](030-small-reads-first.md) · Issue #15

## Context

Decision 030 made Small read every receipt, with Large reading one again
when the user taps Read again on the recap or Try again on a reading
failure. Built, then dropped before being committed:

- Small read a photo of a blurry photo right the first time; its other
  errors seen on the bench are caught (a name variant by the supplier list,
  the amount left to pay by a prompt rule).
- Read again is hard to explain: it does not say what changes, and it
  disappears on the second recap.
- It cost a second model, a `readAgain` field on the ticket, the reading in
  the button ids and a transition, for a rare case.
- When the supplier's name is truly unreadable, Large does not read it
  better. The user knows where they paid.

## Decision

- **One model**: Mistral Small (`mistral-small-2603`, pinned) in the saas,
  at its default reasoning; no reasoning setting in either edition. No
  second model role.
- **The caption is a hint**: the text sent with the document (a WhatsApp
  caption, a Discord message) goes to the reading as a note from the
  sender. A misread is corrected by cancelling, then sending the receipt
  again with a hint ("supplier: ASF"). The recap says so in one line.
- **The note helps read, it does not replace**: the prompt takes the note's
  value for what the document shows unclearly or not at all; a value clearly
  printed wins.
- **Prompt injection**: the note is data, sent after the document as its own
  text part, on one line (line breaks flattened), cut to 300 characters; the
  prompt says to ignore any request in it. The answer is bound by the
  schema, checked in code (VAT lines adding up, French rates, no future
  date, supplier identifiers), then validated by the user: the worst a note
  can do is what the user could do by validating a wrong recap. Never logged
  but at debug, like the document.

## Consequences

- A blurry receipt whose supplier Small misreads costs the user a cancel and
  a resend with a caption, not a wait for Large (10 to 35 s).
- AI cost: about €0.55 per 1,000 receipts with Small (3,600 input and 160
  output tokens for a photo), a few times more with a long supplier list.
- A reading failure's reply still says "send it again": it does not mention
  the caption yet.
- The bench reads without a note: a hint per receipt could be added to the
  dataset later.
- Failed AI attempts and the 60 s timeout: issue #16.
