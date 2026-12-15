# 033: The trial starts on WhatsApp, the website only takes the Pennylane token

Date: 2026-12-15 · Status: accepted · Supersedes the sign-up, the admin and the website of [032](032-onboarding-website.md) · Amends [003](003-unknown-senders-dropped-in-users.md) (saas edition) · Issue #8 · The first receipt before the connection superseded by [034](034-first-receipt-preview.md) (a preview, read again once connected)

## Context

Decision 032 planned a sign-up on the website: an admin signing in by magic
link, connecting Pennylane, then inviting employees. Since then:

- **Pennylane** refused an OAuth app for now (2026-12, too few customers;
  to ask again once in production with more of them). Its API is open from
  the **Essentiel** plan only (24 € excl. VAT a month); the plans firms give
  their clients (Collaboratif, Basique) have no Developers tab.
- A **firm token**, made by an accounting firm, reaches every company the
  firm manages, with the same Company API v2 scopes, the company chosen per
  request (`X-Company-Id`). Whether it works on a Collaboratif company, and
  whether a firm may give it to an app like ours (the API terms speak of
  internal use), is asked to Pennylane and tested with a firm.
- A sign-up form, an email and a password before the first receipt is
  friction; on WhatsApp, the phone number is proven by the message itself.
- **Dext** already takes receipts over WhatsApp, sold to firms with a full
  pre-accounting platform. Ours stays one thing: photo, recap, Pennylane.

## Decision

- **WhatsApp only on the landing page.** Discord (and the others later) is
  named in the FAQ only.
- **The trial starts on WhatsApp** (saas edition). The landing page's
  button and QR code open a conversation with a prefilled message. A
  message from an unknown number creates its company and its user: the
  account is the WhatsApp number, with no email and no password.
- **The first receipt is read before Pennylane is connected**: the user
  sees the recap first. On Validate, without a token, the bot sends a
  one-time link (expiring) to a web page with one field, the company API
  token, and a short guide (Pennylane settings → Connectivity → Developers,
  API V2: suppliers, supplier invoices, file attachments, transactions read).
  The token is checked against Pennylane (`/me`) before it is stored
  encrypted (011), then the waiting receipt is imported. A token is never
  sent in the conversation.
- **10 imported invoices are free** per company. The bot warns at 8; at 10
  it sends a Stripe payment link (hosted checkout and customer portal: no
  billing pages of ours). Price open; Stripe is built when a first user gets
  near 10.
- **The website is `apps/web`, in Next.js** (not the Vite single-page app
  of 032): static landing page for search engines, the token page, the
  brand of [`docs/brand`](../../brand/README.md), Figtree self-hosted.
- **Accounting firms next, if the firm token holds**: the firm connects its
  firm token once, and each client company gets an invitation link (QR
  code) that the firm sends from its own address. A new decision then.
- Postponed from 032: the admin, the sign-in by magic link, the web
  management of employees. The invitation code of 032 stays the way to join
  an existing company (firms' clients, employees).

## Consequences

- In the saas edition, an unknown sender is no longer always ignored (003):
  a first message starts a trial. The self-hosted edition is unchanged.
- Reading before the token means reading without the company's Pennylane
  suppliers (today a missing token fails the ticket): the supplier is to be
  matched at import instead. To settle when building it.
- Anyone can start a trial: 10 free invoices per number caps the AI cost
  (about 0.06 cent a reading).
- Trial users' phone numbers and files are stored from the first message:
  deleting the files of final tickets (open questions) and the GDPR work
  (#7) come before selling to firms.
- The direct trial only fits Pennylane Essentiel customers: the landing
  page says so, and points the others to their accountant.
- Issues #17 to #21 are reorganised around this order.
