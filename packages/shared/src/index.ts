/** Code shared by the apps in this repo. */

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

/** Every API error body. Both apps use this one definition. */
export interface ApiError {
  error: 'invalid' | 'full' | 'not found' | 'too large' | 'internal error';
  message: string; // a plain sentence, safe to show to a visitor
}

/** The fixed error messages in the API's error table; the validators' messages are below. */
export const MESSAGES = {
  listFull: 'The list is full (50 todos). Delete one first.',
  tooLarge: 'Requests can be at most 4 KB.',
  todoNotFound: "That todo doesn't exist any more.",
  routeNotFound: 'No such API route.',
  badSince: 'since must be a time such as 2026-12-17T10:00:00Z.',
  internal: 'Something went wrong. Try again.',
  network: "Couldn't reach the server. Try again.",
} as const;

const VALIDATION_MESSAGES = {
  shape: 'Send a JSON object with text and tags.',
  emptyText: 'Write something for the todo.',
  longText: `A todo can be at most ${LIMITS.maxTextLength} characters.`,
  tooManyTags: `A todo can have at most ${LIMITS.maxTags} tags.`,
  badTag: (tag: string) =>
    `Tag "${tag}" must be 1–${LIMITS.maxTagLength} letters, digits or hyphens, starting with a letter or digit.`,
  done: 'Send a JSON object with done set to true or false.',
} as const;

/**
 * Trims and lower-cases each tag, drops empty ones and merges duplicates, keeping first-seen
 * order. A string is split on commas first, so the web form's text can be passed as it is:
 * normaliseTags('Home, work, home,') → ['home', 'work']. It never rejects; validation does.
 */
export function normaliseTags(input: string | readonly string[]): string[] {
  const parts = typeof input === 'string' ? input.split(',') : input;
  const seen = new Set<string>();
  for (const part of parts) {
    const tag = part.trim().toLowerCase();
    if (tag !== '') seen.add(tag);
  }
  return [...seen];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks an unknown value (a parsed request body, or the form's values) against the rules:
 * an object with `text` (string) and `tags` (string array, may be empty). Trims the text and
 * normalises the tags, then checks the limits. Returns the cleaned NewTodo or the first
 * failing rule's message. Extra fields are ignored.
 */
export function validateNewTodo(input: unknown): Validation<NewTodo> {
  if (
    !isRecord(input) ||
    typeof input.text !== 'string' ||
    !Array.isArray(input.tags) ||
    !input.tags.every((tag): tag is string => typeof tag === 'string')
  ) {
    return { ok: false, message: VALIDATION_MESSAGES.shape };
  }
  const text = input.text.trim();
  if (text === '') return { ok: false, message: VALIDATION_MESSAGES.emptyText };
  if (text.length > LIMITS.maxTextLength) {
    return { ok: false, message: VALIDATION_MESSAGES.longText };
  }
  const tags = normaliseTags(input.tags);
  if (tags.length > LIMITS.maxTags) {
    return { ok: false, message: VALIDATION_MESSAGES.tooManyTags };
  }
  const badTag = tags.find((tag) => !TAG_PATTERN.test(tag));
  if (badTag !== undefined) return { ok: false, message: VALIDATION_MESSAGES.badTag(badTag) };
  return { ok: true, value: { text, tags } };
}

/** Checks that an unknown value is an object whose `done` is a boolean. Extra fields ignored. */
export function validateDonePatch(input: unknown): Validation<DonePatch> {
  if (!isRecord(input) || typeof input.done !== 'boolean') {
    return { ok: false, message: VALIDATION_MESSAGES.done };
  }
  return { ok: true, value: { done: input.done } };
}

/** Turns a display name into a URL-safe slug. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
