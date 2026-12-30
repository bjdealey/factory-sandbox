# Interfaces: Tagged Todos — V1

The contracts between `packages/shared`, `apps/api` and `apps/web`. Behaviour is in
[SPEC.md](SPEC.md); limits are in [CONSTRAINTS.md](../CONSTRAINTS.md). The code must match this
file; if it can't, the spec changes first.

```
apps/web ──(HTTP JSON, same origin)──▶ apps/api
    │                                      │
    └──────────── import ─────▶ packages/shared ◀── import
```

`packages/shared` is the only code both apps import. Neither app imports the other.

## 1. `packages/shared`

Exported from `packages/shared/src/index.ts` (the existing `slugify` stays).

```ts
/** Shown as the page heading and the browser tab title. */
export const productName = 'Tagged Todos';

/** The product limits from CONSTRAINTS.md. Both apps read them from here; none is repeated. */
export const LIMITS = {
  maxTodos: 50,
  maxTextLength: 200,
  maxTags: 5,
  maxTagLength: 20,
  maxBodyBytes: 4096,
} as const;

/** A valid tag after normalising: 1–20 of a-z, 0-9 and "-", starting with a letter or digit. */
export const TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,19}$/;

/** A todo as the API returns it. */
export interface Todo {
  id: string; // opaque; the API makes it with crypto.randomUUID()
  text: string; // trimmed, 1–200 characters
  tags: string[]; // normalised, 0–5, each matching TAG_PATTERN, in the order first given
  done: boolean;
  createdAt: string; // ISO 8601, UTC, set by the API
}

/** What a client sends to add a todo. */
export interface NewTodo {
  text: string;
  tags: string[];
}

/** What a client sends to tick or untick a todo. */
export interface DonePatch {
  done: boolean;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; message: string };

/** Every API error body (section 2). Both apps use this one definition. */
export interface ApiError {
  error: 'invalid' | 'full' | 'not found' | 'too large' | 'internal error';
  message: string; // a plain sentence, safe to show to a visitor
}

/** The fixed error messages in section 2's table; the validators' messages are below. */
export const MESSAGES = {
  listFull: 'The list is full (50 todos). Delete one first.',
  tooLarge: 'Requests can be at most 4 KB.',
  todoNotFound: "That todo doesn't exist any more.",
  routeNotFound: 'No such API route.',
  internal: 'Something went wrong. Try again.',
  network: "Couldn't reach the server. Try again.",
} as const;

/**
 * Trims and lower-cases each tag, drops empty ones and merges duplicates, keeping first-seen
 * order. A string is split on commas first, so the web form's text can be passed as it is:
 * normaliseTags('Home, work, home,') → ['home', 'work']. It never rejects; validation does.
 */
export function normaliseTags(input: string | readonly string[]): string[];

/**
 * Checks an unknown value (a parsed request body, or the form's values) against the rules:
 * an object with `text` (string) and `tags` (string array, may be empty). Trims the text and
 * normalises the tags, then checks the limits. Returns the cleaned NewTodo or the first
 * failing rule's message. Extra fields are ignored.
 */
export function validateNewTodo(input: unknown): Validation<NewTodo>;

/** Checks that an unknown value is an object whose `done` is a boolean. Extra fields ignored. */
export function validateDonePatch(input: unknown): Validation<DonePatch>;
```

### Validation messages

The messages are part of the contract: the API returns them and the page shows them as they
are. Checks run in this order and the first failure wins.

| Rule broken                                                        | `message`                                                                               |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Not an object, `text` not a string, `tags` not an array of strings | `Send a JSON object with text and tags.`                                                |
| Text empty after trimming                                          | `Write something for the todo.`                                                         |
| Text over 200 characters after trimming                            | `A todo can be at most 200 characters.`                                                 |
| More than 5 tags after normalising                                 | `A todo can have at most 5 tags.`                                                       |
| A tag fails `TAG_PATTERN`                                          | `Tag "<tag>" must be 1–20 letters, digits or hyphens, starting with a letter or digit.` |
| `done` missing or not a boolean (PATCH)                            | `Send a JSON object with done set to true or false.`                                    |

Lengths count UTF-16 code units (`string.length`), the same in both apps.

## 2. HTTP API (`apps/api`)

All routes are registered inside `createApp()` before its `/api/*` 404 catch-all. Requests and
responses are JSON (`Content-Type: application/json`). Every `/api/*` response carries
`Cache-Control: no-store`. There is no auth and no CORS: the page is served from the same
origin.

### Errors

Every error response, old routes included, has one shape: `ApiError` from `packages/shared`
(section 1), `{ error, message }`. The messages come from `MESSAGES` or the validators; none is
written out a second time in either app.

| Status | `error`          | When                                               | `message`                       |
| ------ | ---------------- | -------------------------------------------------- | ------------------------------- |
| 400    | `invalid`        | Body isn't JSON, or fails validation               | the validator's, from section 1 |
| 404    | `not found`      | `PATCH` on an unknown id                           | `MESSAGES.todoNotFound`         |
| 404    | `not found`      | Any unknown `/api/*` path (the existing catch-all) | `MESSAGES.routeNotFound`        |
| 409    | `full`           | `POST` when the list already holds 50 todos        | `MESSAGES.listFull`             |
| 413    | `too large`      | Body over 4096 bytes (Hono's `bodyLimit`)          | `MESSAGES.tooLarge`             |
| 500    | `internal error` | Anything unexpected; details go to Sentry only     | `MESSAGES.internal`             |

The existing catch-all and error handler gain the `message` field; their `error` values don't
change, and their tests are updated to expect the message.

### Endpoints

| Method and path         | Body        | Success                 | Errors        | Retry-safe |
| ----------------------- | ----------- | ----------------------- | ------------- | ---------- |
| `GET /api/todos`        | —           | `200 { todos: Todo[] }` | 500           | yes        |
| `POST /api/todos`       | `NewTodo`   | `201 { todo: Todo }`    | 400, 409, 413 | **no**     |
| `PATCH /api/todos/:id`  | `DonePatch` | `200 { todo: Todo }`    | 400, 404, 413 | yes        |
| `DELETE /api/todos/:id` | —           | `204`, no body          | —             | yes        |

- **`GET /api/todos`** returns every todo, newest first (latest `createdAt` first; a todo added
  later in the same millisecond comes first). No pagination: the 50-todo cap bounds the list.
  If the cap is ever raised, pagination arrives as optional query parameters.
- **`POST /api/todos`** validates with `validateNewTodo`, checks the cap, then stores and
  returns the cleaned todo (`done: false`). Each call adds a todo, so the page never retries it
  automatically.
- **`PATCH /api/todos/:id`** sets `done` and returns the whole todo. Setting the value it already
  has is not an error.
- **`DELETE /api/todos/:id`** removes the todo. Deleting an id that doesn't exist (any more)
  also returns 204, so two visitors deleting the same todo both succeed.
- **`GET /healthz`** is unchanged. `GET /api/hello` is removed.

### The store (`apps/api/src/todos.ts`)

Internal to the API, but `createApp` takes it as an option so each test gets a fresh one.

```ts
export interface TodoStore {
  list(): Todo[]; // newest first; a copy, so callers can't change the store
  add(input: NewTodo): { ok: true; todo: Todo } | { ok: false; reason: 'full' };
  setDone(id: string, done: boolean): Todo | undefined; // undefined: no such id
  remove(id: string): void; // no-op for an unknown id
}

export function createTodoStore(options?: { now?: () => Date; newId?: () => string }): TodoStore;

// apps/api/src/app.ts
export interface AppOptions {
  release: Release;
  webDist?: string;
  onError?: (error: unknown) => void;
  store?: TodoStore; // default: createTodoStore()
}
```

The store is plain memory in one Node process: it is empty after every start (ADR 0002). Node
runs handlers one at a time, so no locking is needed; the cap check and the insert happen in
the same synchronous call.

## 3. Web client (`apps/web/src/api.ts`)

The page talks to the API only through these functions.

```ts
export class ApiRequestError extends Error {
  readonly status: number; // HTTP status, or 0 when the server couldn't be reached
  readonly code: ApiError['error'] | 'network';
}

export function listTodos(): Promise<Todo[]>;
export function addTodo(input: NewTodo): Promise<Todo>;
export function setDone(id: string, done: boolean): Promise<Todo>;
export function deleteTodo(id: string): Promise<void>;
```

`ApiError`, `Todo`, `NewTodo` and `MESSAGES` are imported from `@factory-sandbox/shared`, never
from `apps/api`.

- A non-2xx response throws `ApiRequestError` with the body's `error` and `message`. A body that
  isn't an `ApiError` gives `code: 'internal error'` and `MESSAGES.internal`.
- A network failure throws `status: 0`, `code: 'network'`, `MESSAGES.network`.
- The page validates with `validateNewTodo` before calling `addTodo`, so a 400 is rare; when
  one comes back, its `message` is shown the same way.
- **After every add, tick or delete, success or failure, the page reloads the whole list with
  `listTodos()`.** That is how a visitor sees other people's changes (SPEC "What shared
  means"), and how a visitor told "the list is full" gets to see todos they can delete.
- On failure, the page shows the error's `message` in its alert, except `setDone` failing with
  404: someone else deleted the todo, and the reload simply drops it, with no error shown.
- If the reload itself fails, the page keeps the list it has and shows the load-error alert
  with **Try again**.

### The version (`__VERSION__`)

The page gets its version from a build constant, not from the API:

```ts
// apps/web/src/vite-env.d.ts
/** The version this bundle was built from, without a "v", for example "0.1.4". */
declare const __VERSION__: string;
```

- `apps/web/vite.config.ts` defines it as `JSON.stringify(current.version)`, next to
  `__RELEASE__` and `__ENVIRONMENT__`. `current` is `release()` from `scripts/release.ts`, which
  `/healthz` also uses, so the two agree for one deployment.
- `App` renders `<footer>` after `<main>`, as its sibling, with the text `v` + `__VERSION__`. It
  reads the constant while rendering, not when the module loads.
- Vitest doesn't use `apps/web/vite.config.ts`, so tests that render `App` set the constant with
  `vi.stubGlobal('__VERSION__', …)`. `App` has no fallback for a missing one.

## 4. The page's accessible names

Tests (component and end to end) find elements by these roles and names, so they are part of
the contract.

| Element                | Role and accessible name                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| Heading                | `heading` level 1, `Tagged Todos`                                                             |
| Text input             | `textbox`, `Todo`                                                                             |
| Tags input             | `textbox`, `Tags (comma-separated)`                                                           |
| Add button             | `button`, `Add`                                                                               |
| Form or action error   | `alert`, containing the message                                                               |
| Filter bar             | `group`, `Filter by tag`; inside it `button`s `All` and one per tag, each with `aria-pressed` |
| The list               | `list`, `Todos`; one `listitem` per todo                                                      |
| A todo's checkbox      | `checkbox`, `Mark <text> done`, checked when done                                             |
| A todo's tag           | `button`, `<tag>`, inside the todo's `listitem`                                               |
| A todo's Delete button | `button`, `Delete <text>`                                                                     |
| Load error retry       | `button`, `Try again`                                                                         |
| Footer                 | `contentinfo`, whose whole text is `v<version>`                                               |
| Empty state            | text `No todos yet.`                                                                          |
