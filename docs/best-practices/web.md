# Web (Next.js, static)

Rules for a website built with Next.js (App Router), exported as static
files, calling a separate backend from the browser.

## A static site

- `output: 'export'`: `next build` writes HTML, JS and CSS to `out/`, served
  by any static host. No Node server: no API routes, no server actions; data
  comes from the backend's API, called from the browser.
- Settings are `NEXT_PUBLIC_*` variables, read by their full name
  (`process.env.NEXT_PUBLIC_API_URL`: Next replaces that exact text), and
  written into the pages at build time: one build per environment.
  `next.config.ts` checks them in the build phase and stops the build when
  one is missing or malformed.
- **Why:** nothing to run, secure or scale; a missing setting fails the
  build, not a visitor clicking a dead link.

## Folders

```
src/
├── app/                      # routes only: layout, metadata, icons, one page.tsx per URL
│   ├── layout.tsx
│   ├── page.tsx
│   └── connexion-pennylane/
│       └── page.tsx
├── landing/                  # a feature: its components and specs
├── pennylane-connection/     # a feature: its component, its API calls, its spec
└── whatsapp.ts               # what several features share
```

- `app/` holds routes: a `page.tsx` sets its metadata and renders its
  feature's components, nothing else. A feature is a folder of `src/`, like
  a module of the backend ([module-structure.md](module-structure.md)).
- One exported component per file, named after it (`chat-demo.tsx` →
  `ChatDemo`). A small component used by one other only (a form's outcome)
  stays unexported in that file.
- **Why:** changing a URL never moves code; a feature reads alone, its tests
  beside it.

## Server components by default

- A component renders at build time unless marked `'use client'`: no
  JavaScript is sent for it. Mark only the component that needs state,
  effects or the browser, as low in the tree as possible: the text and
  layout of a page stay server-rendered.
- What does not depend on the visitor is computed at build time: a QR code
  is drawn as SVG by a server component, its library never reaches the
  browser.
- The browser (`window.location`) is read in an effect or an event handler,
  never while rendering: the build has no browser. No `setState` called
  synchronously in an effect: an effect sets state from what it awaited.
- **Why:** less JavaScript, pages readable before any script runs, and no
  mismatch between the built HTML and the first render.

## Calling the API

- One file per API (`connection-api.ts`), one function per endpoint. It
  returns one outcome per answer the page shows: a string union, or a
  discriminated union when an answer carries data
  (`{ kind: 'missing_scopes'; missingScopes }`). A network failure is one of
  them: nothing throws to the component.
- Components switch on the outcome: no `fetch`, no status code, no
  `try`/`catch` in them.
- Unlike a backend step ([readability.md](readability.md): a step that may
  fail throws), these answers are not failures: the page has a screen for
  each, and the type lists them all.
- **Why:** the API file knows HTTP, the component knows what to show; an
  answer the page forgets does not compile.

## Texts

- Written where they are shown, in the JSX. A table only maps a value to
  its text (`SCOPE_LABELS`: a scope to its label). No i18n library while the
  site has one language.
- French typography: a non-breaking space (U+00A0) before `?`, `!`, `:`,
  `;`, `%`, `€` and inside `« »`, so a line never starts with them.
- **Why:** a text is read and changed where it appears; a lookup through
  keys hides it.

## Styles

- Tailwind classes in the JSX. The brand's colours and typeface are its
  tokens, in `globals.css` (`@theme`): only those. A lighter shade is a
  token with an opacity (`text-ink/80`, `bg-sage/10`), never a raw hex.
- A look used in several files becomes a component (`SectionTitle`); in one
  file, a constant (`BUTTON_CLASSES`). No `@apply`.
- Mobile first: classes without a prefix are for the phone, `md:` and `lg:`
  for larger screens.
- `prettier-plugin-tailwindcss` orders the classes.
- `<img>` for SVG files: in a static export, `next/image` has no server to
  optimise them (`nextjs/no-img-element` is off).
- **Why:** one palette, the brand's; a page's look is read in its markup;
  the order of classes never shows in a diff.

## Accessibility

- One `h1` per page state. Every field has its `<label>`. An error is
  `role="alert"`, tied to its field (`aria-describedby`, `aria-invalid`).
- An image says what it shows (`alt`, `aria-label`), or is hidden from
  screen readers when the text beside it says the same (`alt=""`,
  `aria-hidden`).
- States are never told apart by colour alone; text contrast is at least
  WCAG AA.
- **Why:** a screen reader, a keyboard or a poor screen must get the same
  page.

## A page that handles a secret

- No third-party script (analytics, chat, fonts from another domain) on it,
  `robots: noindex`, `referrer: 'no-referrer'`.
- A one-time code travels in the URL fragment (`#code`): browsers send it
  neither to the web server nor in a referrer.
- A field for a pasted secret: `type="text"` (seen while pasting), no
  autocompletion nor correction (`autoComplete="off"`, `spellCheck={false}`).
- **Why:** only our code sees the secret; it ends in no log, no index and no
  password manager.

## Tests

- Vitest, jsdom and Testing Library; `*.spec.tsx` beside the component.
- Query as a visitor would: by role and accessible name
  (`getByRole('button', { name: 'Connecter' })`), by label; act with
  `user-event`.
- Fake the network, not the components: `vi.stubGlobal('fetch', …)`
  answering per path and recording the calls. One test per state the page
  can show.
- `NEXT_PUBLIC_*` variables are set in `vitest.config.ts`, as the build
  would.
- **Why:** a test breaks when what the visitor sees changes, not when the
  markup is reorganised.
