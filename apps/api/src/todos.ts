import { LIMITS, type NewTodo, type Todo } from '@factory-sandbox/shared';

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
