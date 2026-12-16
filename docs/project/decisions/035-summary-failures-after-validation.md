# 035: The summary tells only the failures after the validation

Date: 2026-12-16 · Status: accepted · Supersedes the ❌ group of the summary
in [023](023-conversation-without-follow-up.md) (every failed ticket)

## Context

The summary (decision 023) groups every ticket changed since the last one,
failed tickets included. A failure before the validation is already told:
the reading, the recap or the preview that fails gets a reply at once (the
user waits for it). Testing the trial (decision 034) showed it: a first
receipt whose reading failed came back in the user's first summary, under
"❌ Not imported, please send them again", though they had been told and
had sent it again.

A failure after the validation (the import) is told by ❌ only: the summary
is the only text saying why. The failure code does not tell one from the
other (`PENNYLANE_*` codes come from the reading too, when the suppliers
cannot be listed).

## Decision

- Failed tickets are still kept, whatever the step.
- A ticket records `validatedAt`, when the user validated its recap
  (`startImport`).
- The ❌ group of the summary shows only the failed tickets with a
  `validatedAt`: the imports that failed. The other failures are left out,
  like cancelled and duplicate tickets.

## Consequences

- Every ticket of a summary has been read: a line always names its
  supplier, amount and date (the "receipt sent on" line is gone).
- A preview replaced once its connection link expired (decision 034) is
  told by its ❌ only: the user has sent another receipt since.
- No backward compatibility: the column is in the `init` migration, the
  development database is reset.
