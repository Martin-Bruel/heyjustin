# 005: A generic messaging module with one strategy per app

Date: 2026-11-20 · Status: accepted · Message edits and `recapMessageId` removed by [023](023-conversation-without-follow-up.md) · Errors typed by [024](024-typed-messaging-errors.md)

## Context

The product must not depend on WhatsApp: a self-hosted install may prefer
Discord, Slack or Telegram, and a hosted one may serve several at once.

## Decision

- `messaging` is a transport knowing channels, never tickets: a
  `MessagingGateway` routes each call to the `ChannelStrategy` of the channel.
- Provider-neutral types: `IncomingMessage`, `OutgoingMessage` (text, reply-to,
  buttons), `ReactionUpdate` (emoji), attachments downloaded through the gateway.
- `tickets` formats its own content (`tickets/messages/`, one file per
  message: emoji per reaction, English recap, summary…) in `TicketNotifierService`, and receives messages in
  `TicketMessageHandler`.
- Button ids are opaque to `messaging`: it carries them to the app and back
  on a click. `tickets` writes and reads its own in one place,
  `ValidationButton` (`ticket:<validate|cancel>:<ticketId>`, 2026-12-02).
  At most 64 bytes, the tightest limit (Telegram `callback_data`; Discord
  100, WhatsApp 256, Slack 255). Apps without buttons (SMS, Signal) will turn
  a text answer into a click in their strategy.
- `send` returns the id of the sent message on the app (2026-12-02): the
  ticket keeps its recap's (`recapMessageId`), so the recap is rewritten
  without the click carrying it around.
- Discord: bot on the Gateway, direct messages only (no privileged intent),
  previous bot reaction removed before adding the new one. WhatsApp: to do,
  as a webhook controller + signature guard inside `messaging/whatsapp/`.

## Consequences

- Adding an app touches `messaging/` only.
- Button ids are shared by every channel; the click handling (scenario 2) is
  still to build.
