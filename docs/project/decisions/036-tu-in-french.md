# 036: French texts address the user as "tu"

Date: 2026-12-17 · Status: accepted · Supersedes "vous" in
[025](025-user-language.md) · Issue #22

## Context

Decision 025 had the French texts address the user as "vous". The landing
page (issue #21) says "tu", as most chats on WhatsApp do: the bot and the
connection page then spoke to the user more formally than the page that
brought them.

## Decision

- **Every French text addresses the user as "tu"**: the bot's messages
  (welcome, recap, preview, rejections, failure reasons, summary) and the
  website (landing and connection page).
- **Requests in the imperative**, as in a chat ("Renvoie-le.", "Envoie un
  seul justificatif par message"), rather than "Merci de…".
- Button labels stay in the infinitive ("Valider", "Annuler",
  "Réessayer"), as usual for buttons.

## Consequences

- A new French text says "tu"; the English texts are unchanged.
