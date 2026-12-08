# 028: The WhatsApp channel, answers only

Date: 2026-12-08 · Status: accepted · Completes the WhatsApp part of
[005](005-generic-messaging-module.md), within [023](023-conversation-without-follow-up.md)

## Context

WhatsApp is the main channel of the target users; only Discord existed.
Meta's Cloud API pushes what users send to a public URL (a webhook), where
Discord keeps a connection we open. Outside the 24 h window opened by the
user's last message, only paid, approved templates can be sent; since
decision 023 we never write first.

## Decision

- **`messaging/whatsapp/`**, loaded when `WHATSAPP_ACCESS_TOKEN` is set (with
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`):
  a webhook controller, a signature guard, a Graph API client (`fetch`, no
  SDK, API `v25.0`) and the strategy.
- **Webhook** at `/webhooks/whatsapp`: `GET` echoes `hub.challenge` for our
  verify token; `POST` is let through only when `X-Hub-Signature-256` is the
  HMAC-SHA256 of the raw body with the app secret (`rawBody: true` in
  `main.ts`), answers 200 at once and processes after. A notification sent
  again is a message already received, ignored by tickets
  (`@@unique([channel, sourceMessageId])`).
- **Reading**: a text, or a media (image, document, video, audio, sticker,
  its caption as the text, its media id as the attachment's `ref`), becomes
  an `IncomingMessage`; a `button_reply` a `ButtonClick` on the message it
  answers (`context.id`). Ignored: the user's reactions, notifications for
  another number of the app, delivery statuses except `failed` (a warning,
  `messaging.message.delivery_failed`, with Meta's codes only). An
  unreadable notification is logged with its issue count only: it holds
  phone numbers and texts.
- **Sending**: buttons as an `interactive` `button` message (their style
  ignored), a reply as `context.message_id`, a reaction removed with an
  empty emoji, "typing…" as `typing_indicator` on the user's message (which
  also marks it read), shown once: 25 s at most, sent again it is accepted
  but not shown again (tried 2026-12-08).
- **Errors** (decision 024): Meta's codes become `WhatsApp*Error`, never
  Meta's text (it may echo the phone number). 131047 (outside the 24 h
  window) is a `WhatsAppUnreachableError`: should not happen, logged like a
  Discord user who blocked the bot.
- **Not handled**: the 24 h window and templates. We only answer the user.

## Consequences

- A local install needs a public HTTPS URL for the webhook: a tunnel (ngrok)
  in development.
- A reading longer than 25 s (35 s seen with Mistral Large 4) leaves the
  user without "typing…" until the recap.
- Writing first (a late failure, an onboarding) needs templates: a new
  decision.
