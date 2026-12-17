# ADR 0003: No sign-in; one shared list, bounded by limits

## Status

Accepted (with the spec PR, Gate 1)

## Date

2026-12-17

## Context

The owner chose one shared list with no sign-in. The staging and production URLs are public, so
anyone who finds them can add, tick and delete todos. With no auth, the only protection against
someone filling the server's memory or posting huge payloads is limits on what one request and
the whole list can hold.

## Decision

- No accounts, sessions, cookies or tokens. Every visitor sees and changes the same list.
- The API enforces the limits in CONSTRAINTS.md on every request: at most 100 todos (409
  after that), 200 characters of text, 5 tags of 20 characters, 4 KB bodies (413).
- The page tells visitors the list is shared and is emptied on every deploy.
- Todo text and tags are rendered as text only, never as HTML.

## Alternatives Considered

### Per-browser lists with an anonymous cookie

- Pros: visitors don't see or delete each other's todos.
- Cons: a cookie, a per-owner store, and limits per owner as well as overall; more API work.
- Rejected in the interview: one shared list is enough to prove the product.

### Real accounts (password or OAuth)

- Pros: private lists, the start of a real product.
- Cons: several more issues, secrets and personal data to handle; far beyond Checkpoint 6.
- Rejected: deferred to a later version (SPEC "Out of Scope").

### Rate limiting

- Pros: slows down a script deleting or adding todos in a loop.
- Cons: needs per-client state (IP addresses behind Railway's proxy) and tuning.
- Deferred: the caps bound memory, and losing the list costs nothing (it empties on every
  deploy anyway).

## Consequences

- Anyone can delete everyone's todos. Acceptable for a toy whose data is disposable; listed as
  a known risk on the spec PR.
- No personal data is collected, so there's nothing to protect under privacy law beyond what
  visitors choose to type; the page warns that the list is public.
- Adding accounts later means a new ADR superseding this one, a per-owner store, and a
  database (ADR 0002).
