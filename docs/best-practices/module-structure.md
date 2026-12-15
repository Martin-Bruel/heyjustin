# Module structure

## Modules by capability

One Nest module per business capability (`tickets`, `users`) or technical
capability (`messaging`, `prisma`). Module folders are named after what they
manage: plural for a collection of entities (`tickets/`, `users/`), the domain
name otherwise (`messaging/`, `prisma/`).

## Role folders, plural

Inside a module, files are grouped by role, folder names in the **plural**:

```
src/<module>/
├── controllers/    # HTTP entry points (@Controller)
├── dto/            # what an HTTP request carries, one DTO per body or query (`dto/`, as Nest names it)
├── filters/        # exception filters: the module's errors as HTTP answers
├── handlers/       # non-HTTP entry points: messages, events
├── services/       # business flows, one service per use case
├── repositories/   # persistence (+ row mappers)
├── models/         # entities, value objects, state machines
├── errors/         # business errors of the module
├── events/         # in-process events the module announces: their name and payload (`pennylane-connected.event.ts`)
├── messages/       # texts sent to users, one file per message, its languages side by side
├── utils/          # pure functions and the constants they use, one subject per file
├── index.ts        # public API
└── <module>.module.ts
```

`messages/` holds what users read, one `<message>.message.ts` per message
(`recap.message.ts`, `summary.message.ts`), with its text in every language
side by side, as the user reads it: a function of the values, already
formatted (`Localized<(recap: Recap) => string>`, `src/i18n/`). The message
itself is a plain function of its parameters and the language
(`recapMessage(invoiceDetails, language)`): it computes the values and
returns the text; whoever writes to someone passes their language
(`user.language`). Texts shared by several messages get a file of their own
(`failure-code-texts.ts`). To change a text, open its message: the sentence
and its translation are there. The service that sends messages (a notifier)
stays in `services/`. Not a module of its own: it reads the module's models,
which would make a cycle.

`utils/` holds the pure functions of one subject and their constants (no
I/O, no state, no Nest provider), pulled out of the service that uses them so
it reads as the flow: `bank-label.util.ts`. One file per subject, named
`<subject>.util.ts` as in Nest's own `packages/common/utils/`, never a
catch-all `utils.ts`; a constant used by one file only stays in that file.
What several modules use goes to the global `src/utils/` (below).

Only create the folders a module needs. A small technical module may have no
role folder at all. A folder per provider is fine inside a technical module
(`messaging/discord/`).

File names are singular, kebab-case, suffixed by their role:
`ticket.repository.ts`, `receive-ticket.service.ts`, `ticket-message.handler.ts`.

`*.client.ts` (`PennylaneClient`, `DiscordClient`) is the low-level access to
an external system: HTTP calls or a connection, retries, credentials, no
business. The `*.service.ts` of the module build on it and speak its domain
(`PennylaneInvoicesService.importSupplierInvoice`). Both are `@Injectable()`;
the suffix tells the level.

## `index.ts` is the public API

Each module has an `index.ts` exporting what other modules may use (its Nest
module, the services and types meant for others). Everything else is internal.

- Other modules import **only** from `index.js`: `import { UserRepository } from '../users/index.js'`.
- Inside a module, import files directly (`./repositories/user.repository.js`), **never** the
  module's own `index.ts`: it creates import cycles.
- With ESM (`"module": "nodenext"`), write `../users/index.js`: directory imports
  are not allowed.
- One `index.ts` per module, not per folder: folder barrels add files without
  protecting anything.

**Why:** it makes the public surface explicit and a deep import visibly
wrong in review. It is a convention, not enforced: to enforce it, add
dependency-cruiser with a rule "an import into `src/<module>/` from another
module must target `index.ts`" (ESLint/oxlint `no-restricted-imports` cannot
express it generically, it matches import strings, not resolved paths).

## Dependency direction

Dependencies between modules form a graph without cycles, pointing from
business modules to technical ones:

```
tickets ──▶ users ──▶ messaging
   │          │
   └──────────┴─────▶ prisma
```

- A technical module (`messaging`, `prisma`) never imports a business module.
- When a lower module must call a higher one (e.g. deliver a received message),
  the higher one **subscribes** with a callback (`gateway.onMessage(handler)`),
  or the lower one **announces an event** the higher one handles
  (`@nestjs/event-emitter`: onboarding emits `PENNYLANE_CONNECTED`, a
  handler of tickets has `@OnEvent(PENNYLANE_CONNECTED)`): the dependency
  keeps pointing down.
- If two modules import each other, first check the split: move the shared
  part down or invert with a subscription. `forwardRef` (Nest's way to
  resolve a cycle) is allowed for a specific case, approved by the
  maintainer, with a comment where it is used saying why. Never inside
  `ConditionalModule.registerWhen()`: it resolves the reference at once, and
  the app fails at startup (`Cannot access … before initialization`), which
  vitest does not show.

## Shared concepts have an owner

A type used by several modules (e.g. `Channel`) is defined in the module that
owns the concept (`messaging`) and imported from its `index.ts`. Avoid a
`shared/` folder: it becomes a dumping ground coupling every module.

The one exception is `src/utils/`, imported from its `index.ts`: pure
functions for a concept no module owns, used by several of them, one
`<subject>.util.ts` per concept. Today: `calendar-day.util.ts` (a day is a
`Date` at UTC midnight: `parseDay`, `formatDay`, `addDays`) and
`money.util.ts` (integer cents: `toCents`, `fromCents`, `formatCents`).
Business rules never go there, only conversions and arithmetic on such a
concept; a function used by one module stays in that module's `utils/`.
