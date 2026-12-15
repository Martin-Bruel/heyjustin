# 032: The onboarding website, employees join with an invitation link

Date: 2026-12-11 · Status: sign-up, admin and website superseded by [033](033-whatsapp-trial.md) (the trial starts on WhatsApp) · Amends [011](011-pennylane-api-token.md) (the token set from the site in the saas edition) · Issue #8

## Context

Users are inserted by hand, and the saas edition has no way to set a
company's Pennylane token (decision 015). A company must be able to sign up,
connect Pennylane and add its employees alone.

Adding an employee by typing their phone number would make the bot write
first: on WhatsApp, outside the 24 h window, only paid templates approved by
Meta can be sent (decision 028); on Discord, nobody knows their user id; and
nothing proves the number typed is the employee's.

## Decision

- **Two kinds of people.** An `Admin` signs in on the website and manages
  one company; a `User` is an employee on a messaging channel (unchanged).
  The same person can be both, as two records.
- **Sign-in by magic link** (an email with a one-time link), no password.
  With better-auth (magic link plugin, Prisma adapter, sessions in
  PostgreSQL), through its community NestJS integration; its `user` table is
  renamed so it does not clash with ours. To confirm when building it: a
  home-made magic link is the fallback.
- **Sign-up** creates the company and its first admin.
- **Pennylane**: the admin pastes a company API token (decision 011). It is
  checked against Pennylane (`withToken`, the account) before it is stored
  encrypted. The site shows whether Pennylane is connected; a 401 marks the
  company disconnected and emails its admins. OAuth through Pennylane's
  partner program is asked for now and comes later, in `forCompany`
  (decision 017).
- **Employees join with an invitation.** The admin creates one (name,
  language); the site shows a `wa.me` link that writes `JOIN <code>` to our
  number, and the same code to send to the Discord bot. A new `onboarding`
  module listens to the messaging gateway for unknown senders (as decision
  003 planned): a valid code creates the `User` with their real channel and
  id, and the bot answers with a welcome inside the window the employee
  opened. The code is used once and expires. No template, one flow for every
  channel, and the number is proven. Other messages from unknown senders
  stay ignored.
- **The admin manages employees**: list, remove, change their language.
- **The website is `apps/web`**: a React single-page app (Vite) calling the
  back's HTTP API, with the landing page in it at first.
- **saas edition only.** The self-hosted edition keeps
  `PENNYLANE_API_TOKEN` and users inserted by hand.

## Consequences

- The back gets an HTTP API and authentication, and an email sender.
- An employee who never sends the code never becomes a user.
- One admin manages one company: an accounting firm with many client files
  (open questions) needs a many-to-many later.
- Not in scope: billing, batch inputs (email, web upload).
- Built in order, one issue each: authentication and sign-up, the
  Pennylane connection, invitations, the employee list, the landing page.
