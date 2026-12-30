import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  TAG_PATTERN,
  normaliseTags,
  productName,
  validateNewTodo,
  type Todo,
} from '@factory-sandbox/shared';
import { ApiRequestError, addTodo, deleteTodo, listTodos, setDone } from './api.ts';
import { reportError, type TodoFeature } from './sentry.ts';

function errorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : String(error);
}

function isTagParam(part: string): boolean {
  const key = part.split('=')[0] ?? '';
  try {
    return decodeURIComponent(key.replace(/\+/g, ' ')) === 'tag';
  } catch {
    return false;
  }
}

/** The tag in the page URL if it follows the tag rule, else null. It is only ever shown as text. */
function tagFromUrl(): string | null {
  const value = new URLSearchParams(window.location.search).get('tag');
  return value !== null && TAG_PATTERN.test(value) ? value : null;
}

/** Puts `tag` in the URL's query (or removes it), leaving the rest of the URL as it was. */
function writeTagToUrl(tag: string | null) {
  const others = window.location.search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => part !== '' && !isTagParam(part));
  const parts = tag === null ? others : [...others, `tag=${encodeURIComponent(tag)}`];
  const search = parts.length === 0 ? '' : `?${parts.join('&')}`;
  if (search === window.location.search) return;
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${search}${window.location.hash}`,
  );
}

export function App() {
  // null until the first load succeeds; after that a failed reload keeps what we have.
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [tags, setTags] = useState('');
  const [adding, setAdding] = useState(false);
  // The one tag the list is filtered by, or null for All. It starts from the page URL and is
  // checked against the todos once they load; the URL follows it (see the effect below).
  const [filterTag, setFilterTag] = useState<string | null>(tagFromUrl);
  // Only the newest request may change the list, so a slow old reply can't overwrite a new one.
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const id = ++latestLoad.current;
    try {
      const loaded = await listTodos();
      if (id !== latestLoad.current) return;
      setTodos(loaded);
      // A filter nobody matches any more would show an empty list, so it goes back to All.
      setFilterTag((chosen) =>
        chosen !== null && loaded.some((todo) => todo.tags.includes(chosen)) ? chosen : null,
      );
      setLoadError(null);
    } catch (error) {
      reportError(error, 'todos.list');
      if (id !== latestLoad.current) return;
      setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    writeTagToUrl(filterTag);
  }, [filterTag]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Adding isn't retry-safe, so a second submit while one is in flight is ignored.
    if (adding) return;
    const checked = validateNewTodo({ text, tags: normaliseTags(tags) });
    if (!checked.ok) {
      setFormError(checked.message);
      return;
    }
    setAdding(true);
    try {
      await addTodo(checked.value);
      setFormError(null);
      setFilterTag(null);
      setText('');
      setTags('');
    } catch (error) {
      reportError(error, 'todos.add');
      setFormError(errorMessage(error));
    }
    await load();
    setAdding(false);
  }

  // Ticking and deleting are retry-safe, so they need no in-flight guard. Either way the list
  // reloads, so the page shows what the server holds. Only a tick may hide a 404 (the todo was
  // deleted by someone else); a delete's 404 means a missing route, which the visitor must see.
  async function change(
    feature: TodoFeature,
    action: () => Promise<unknown>,
    options: { ignoreNotFound?: boolean } = {},
  ) {
    setFormError(null);
    try {
      await action();
    } catch (error) {
      const hidden =
        options.ignoreNotFound === true && error instanceof ApiRequestError && error.status === 404;
      if (!hidden) {
        reportError(error, feature);
        setFormError(errorMessage(error));
      }
    }
    await load();
  }

  function toggleFilter(tag: string) {
    setFilterTag((chosen) => (chosen === tag ? null : tag));
  }

  const tagsInUse = [...new Set((todos ?? []).flatMap((todo) => todo.tags))].sort();
  const shown = (todos ?? []).filter((todo) => filterTag === null || todo.tags.includes(filterTag));

  return (
    <>
      <main>
        <h1>{productName}</h1>
        <p>One list, shared with everyone who has this link. It&apos;s emptied on every deploy.</p>

        <form onSubmit={(event) => void onSubmit(event)}>
          <label>
            Todo
            <input type="text" value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <label>
            Tags (comma-separated)
            <input type="text" value={tags} onChange={(event) => setTags(event.target.value)} />
          </label>
          <button type="submit" disabled={adding}>
            Add
          </button>
        </form>
        {formError !== null && <p role="alert">{formError}</p>}

        {loadError !== null && (
          <div role="alert">
            <p>{loadError}</p>
            <button type="button" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}

        {todos !== null &&
          (todos.length === 0 ? (
            <p>No todos yet.</p>
          ) : (
            <>
              <div role="group" aria-label="Filter by tag">
                <button
                  type="button"
                  aria-pressed={filterTag === null}
                  onClick={() => setFilterTag(null)}
                >
                  All
                </button>
                {tagsInUse.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={filterTag === tag}
                    onClick={() => toggleFilter(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <p>{`${todos.filter((todo) => todo.done).length} of ${todos.length} done`}</p>
              <ul aria-label="Todos">
                {shown.map((todo) => (
                  <li key={todo.id}>
                    <input
                      type="checkbox"
                      aria-label={`Mark ${todo.text} done`}
                      checked={todo.done}
                      onChange={() =>
                        void change('todos.tick', () => setDone(todo.id, !todo.done), {
                          ignoreNotFound: true,
                        })
                      }
                    />{' '}
                    {todo.done ? <s>{todo.text}</s> : <span>{todo.text}</span>}{' '}
                    {todo.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={filterTag === tag}
                        onClick={() => toggleFilter(tag)}
                      >
                        {tag}
                      </button>
                    ))}{' '}
                    <button
                      type="button"
                      aria-label={`Delete ${todo.text}`}
                      onClick={() => void change('todos.delete', () => deleteTodo(todo.id))}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </main>
      <footer>{`v${__VERSION__}`}</footer>
    </>
  );
}
