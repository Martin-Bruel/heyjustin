# heyjustin

Expense receipts, straight from your chat app to your accounting.

Employees send a photo or PDF of a receipt to a bot, in the messaging app
they already use. heyjustin reads it with AI, asks the employee to confirm
what it read, then imports the invoice into [Pennylane](https://www.pennylane.com/)
and follows it until it is matched with a bank transaction. No app to
install, no form to fill in.

## How it works

1. **Send:** the employee sends one receipt per message to the bot.
2. **Read:** AI extracts the supplier, date, total, VAT and currency.
3. **Confirm:** the bot replies with a recap and two buttons, _Validate_ / _Cancel_.
4. **Import:** once validated, the invoice is created in the company's Pennylane.
5. **Match:** heyjustin waits for the matching bank transaction in Pennylane.

Until the import, the conversation shows the progress ("is typing…" while
the receipt is read, then the recap). Then the employee follows it through
the reaction the bot puts on their message:

| Reaction | Meaning                                                                              |
| -------- | ------------------------------------------------------------------------------------ |
| 🕓       | Imported in Pennylane, waiting for the bank transaction                              |
| ✅       | Done: imported and matched with a bank transaction                                   |
| ⚠️       | Imported, but no transaction found: to match by hand in Pennylane                    |
| ❌       | Failed: send the receipt again                                                       |
| 🚫       | Cancelled by the employee                                                            |
| 🔁       | Already sent before                                                                  |

## Repository

```
apps/back/          NestJS backend (TypeScript, Prisma, PostgreSQL)
apps/web/           the website: landing page and Pennylane connection page (static Next.js)
docs/project/       the product: domain, ticket lifecycle, decisions, open questions
docs/best-practices/  architecture and coding rules (NestJS, not project-specific)
docker-compose.yaml local PostgreSQL
```

## Getting started

Requirements: Node.js, Docker, a Discord bot token and a Mistral API key
(or any OpenAI-compatible API, see `.env.example`).

```bash
docker compose up -d
cd apps/back
cp .env.example .env   # fill it in, every variable is explained
npm install
npm run prisma:deploy
npm run start:dev
```

Details in [apps/back/README.md](apps/back/README.md). The Discord bot must
share a server with you to receive your direct messages.

The website (saas edition only), on http://localhost:3001:

```bash
cd apps/web
cp .env.example .env   # the API's URL and Justin's WhatsApp number
npm install
npm run dev
```

Details in [apps/web/README.md](apps/web/README.md).

## Documentation

- [Domain](docs/project/domain.md): vocabulary, ticket lifecycle, modules, channels.
- [Decisions](docs/project/decisions/): why the code is the way it is.
- [Open questions](docs/project/open-questions.md): what is not decided or not built yet.
- [Best practices](docs/best-practices/README.md): rules followed by the code.
