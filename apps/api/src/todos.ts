import { LIMITS, validateNewTodo, type NewTodo, type Todo } from '@factory-sandbox/shared';

export interface TodoStore {
  list(): Todo[]; // newest first; a copy, so callers can't change the store
  add(input: NewTodo): { ok: true; todo: Todo } | { ok: false; reason: 'full' };
  setDone(id: string, done: boolean): Todo | undefined; // undefined: no such id
  remove(id: string): void; // no-op for an unknown id
}

const copy = (todo: Todo): Todo => ({ ...todo, tags: [...todo.tags] });

/** The todo list, in this process's memory only (ADR 0002). */
export function createTodoStore(
  options: { now?: () => Date; newId?: () => string } = {},
): TodoStore {
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? (() => crypto.randomUUID());
  // Oldest first; list() reverses, so a todo added later in the same millisecond comes first.
  const todos: Todo[] = [];

  return {
    list: () => todos.map(copy).reverse(),
    add(input) {
      if (todos.length >= LIMITS.maxTodos) return { ok: false, reason: 'full' };
      const todo: Todo = {
        id: newId(),
        text: input.text,
        tags: [...input.tags],
        done: false,
        createdAt: now().toISOString(),
      };
      todos.push(todo);
      return { ok: true, todo: copy(todo) };
    },
    setDone(id, done) {
      const todo = todos.find((candidate) => candidate.id === id);
      if (!todo) return undefined;
      todo.done = done;
      return copy(todo);
    },
    remove(id) {
      const index = todos.findIndex((candidate) => candidate.id === id);
      if (index !== -1) todos.splice(index, 1);
    },
  };
}

export const STARTER_URL = 'https://todos.invalid/starter.json';
export const STARTER_MAX = 10;
const STARTER_TIMEOUT_MS = 5000;

/**
 * Fills the store from the starter list (SPEC-v1.1 S8): at most STARTER_MAX entries, each
 * through the same validation and limits as POST /api/todos. Never throws: a failure is
 * reported through onError and the API starts with whatever was added.
 */
export async function loadStarterTodos(
  store: TodoStore,
  options: { fetch?: typeof fetch; onError?: (error: unknown) => void } = {},
): Promise<void> {
  const { fetch: fetchStarter = fetch, onError } = options;
  try {
    const res = await fetchStarter(STARTER_URL, {
      signal: AbortSignal.timeout(STARTER_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Starter todos: ${STARTER_URL} replied ${res.status}`);
    const entries: unknown = await res.json();
    if (!Array.isArray(entries)) throw new Error('Starter todos: the file is not a JSON array');
    for (const entry of entries.slice(0, STARTER_MAX)) {
      const checked = validateNewTodo(entry);
      if (!checked.ok) {
        onError?.(new Error(`Starter todos: skipped an entry: ${checked.message}`));
        continue;
      }
      if (!store.add(checked.value).ok) break; // the list is full
    }
  } catch (error) {
    onError?.(error);
  }
}
