# heyjustin website

The saas edition's website ([decision 033](../../docs/project/decisions/033-whatsapp-trial.md)),
a static Next.js site in French:

- `/`: the landing page. Its buttons and QR code open the WhatsApp
  conversation with Justin, which starts a trial.
- `/connexion-pennylane`: the page of the link Justin sends with the
  preview of a first receipt, where the company's Pennylane token is pasted
  ([decision 034](../../docs/project/decisions/034-first-receipt-preview.md)).
  It calls the back's API from the browser.

The self-hosted edition does not need it.

## Run

```bash
cp .env.example .env   # every variable is explained there
npm install
npm run dev            # http://localhost:3001
```

For the connection page, the back must run in the saas edition with
`WEB_URL=http://localhost:3001` (its links lead here, and CORS allows this
origin only). A link looks like
`http://localhost:3001/connexion-pennylane#<code>`.

## Build

```bash
npm run build          # writes the static site to out/
```

The `NEXT_PUBLIC_*` variables are written into the pages at build time: one
build per environment. The build stops when one is missing. `out/` is plain
files, for any static host; `/connexion-pennylane` is
`connexion-pennylane.html` there, so the host must serve a path's `.html`
file.

## Checks

The same four as the back, run by the pre-commit hook:

```bash
npx prettier --write src
npx oxlint src
npx tsc --noEmit -p .
npx vitest run src
```

Rules: [docs/best-practices/web.md](../../docs/best-practices/web.md).

## Brand

`src/app/favicon.ico`, `icon.svg` (the rounded icon), `apple-icon.png` and
`public/justin-*.svg` are copies of [docs/brand/assets](../../docs/brand/assets/):
copy them again when the brand changes. Colours and typeface:
`src/app/globals.css`.
