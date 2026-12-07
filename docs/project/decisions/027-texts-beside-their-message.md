# 027: Texts beside their message, every language side by side

Date: 2026-12-07 · Status: accepted · Supersedes the texts per language and
the single place applying the language of [025](025-user-language.md)

## Context

Decision 025 put the texts of a module in one dictionary per language
(`tickets/messages/texts/en.ts`, `fr.ts`), a message assembling them with
`defineMessage`. To change one sentence of the recap, a developer opened
`recap.message.ts`, saw only `recap.total(format.money(…))`, found the text in
`en.ts`, and had to read both files to see the recap as the user reads it.
Three notions served only that (`TICKET_TEXTS`, `defineMessage`, the curried
builder). And a message returned a function of the language
(`Translatable`), applied later by `UserMessagesService.send`: where the
language came from was hidden. The texts are written by developers, in two
languages.

## Decision

- **A message's texts live in its file**, every language side by side:
  `recap.message.ts` holds the whole recap in English, then in French, as
  the user reads it, each a function of the values (`RECAP_TEXT:
  Localized<(recap: Recap) => string>`), then the function that computes
  those values (formats the dates and amounts, decides whether the due date
  shows) and returns the text.
- **A message is a plain function of its parameters and the language**:
  `recapMessage(invoiceDetails, language): string`. Whoever writes to
  someone passes their language: the notifier `user.language`; an
  onboarding, before any `User` exists, the language it knows (the
  messaging app's). The parameter is required: a message without a language
  does not compile. `defineMessage`, the per-language dictionaries,
  `Translatable` and `UserMessagesService.send` are removed; `src/i18n/`
  keeps `Language`, `Localized`, the value formats per language, and
  `lines()` (joins a message's lines, leaving out those that do not apply).
- **A message made of repeated parts** (the summary: a section per group, a
  line per ticket) keeps its texts as pieces, typed (`SummaryText`), in the
  same file as their assembly: each group with its title and its whole line,
  the result shown as a comment above it.
- **Texts shared by several messages** have their own file, languages side
  by side: `failure-code-texts.ts` (the reply to a failed receipt and the
  summary).
- Unchanged from 025: `Localized` makes a missing language a compile error,
  the type of a message's values a missing value.

## Consequences

- To change a text, open the message's file: the sentence is there, with its
  variables, next to its translation.
- A condition of the text (the due date line, the VAT rate) is written in
  each language's template: each language can word it its own way.
- Reviewing every French text means opening the 4 files of
  `tickets/messages/`, not one: fine while developers translate; with
  translators, the texts would be exported.
