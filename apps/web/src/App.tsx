import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { normaliseTags, productName, validateNewTodo, type Todo } from '@factory-sandbox/shared';
import { ApiRequestError, addTodo, listTodos } from './api.ts';

function errorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : String(error);
}

export function App() {
  // null until the first load succeeds; after that a failed reload keeps what we have.
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [tags, setTags] = useState('');
  const [adding, setAdding] = useState(false);
  // Only the newest request may change the list, so a slow old reply can't overwrite a new one.
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const id = ++latestLoad.current;
    try {
      const loaded = await listTodos();
      if (id !== latestLoad.current) return;
      setTodos(loaded);
      setLoadError(null);
    } catch (error) {
      if (id !== latestLoad.current) return;
      setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
      setText('');
      setTags('');
    } catch (error) {
      setFormError(errorMessage(error));
    }
    await load();
    setAdding(false);
  }

  return (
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
          <ul aria-label="Todos">
            {todos.map((todo) => (
              <li key={todo.id}>
                {todo.done ? <s>{todo.text}</s> : <span>{todo.text}</span>}{' '}
                {todo.tags.map((tag) => (
                  <span key={tag}>{tag} </span>
                ))}
              </li>
            ))}
          </ul>
        ))}
    </main>
  );
}
