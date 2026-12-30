// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MESSAGES, productName, type Todo } from '@factory-sandbox/shared';
import { App } from './App.tsx';
import { reportError } from './sentry.ts';

vi.mock('./sentry.ts', () => ({ reportError: vi.fn() }));

function todo(id: string, text: string, tags: string[] = [], done = false): Todo {
  return { id, text, tags, done, createdAt: '2026-12-17T10:00:00.000Z' };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function stubFetch(handler: Handler) {
  const fetchStub = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve().then(() => handler(url, init)),
  );
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

function posts(fetchStub: ReturnType<typeof stubFetch>) {
  return fetchStub.mock.calls.filter(([, init]) => init?.method === 'POST');
}

function fillAndSubmit(text: string, tags: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Todo' }), { target: { value: text } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Tags (comma-separated)' }), {
    target: { value: tags },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
}

beforeEach(() => {
  // The page URL outlives a test in jsdom, so each test starts at a plain "/".
  window.history.replaceState(null, '', '/');
  vi.mocked(reportError).mockClear();
  vi.unstubAllGlobals();
  // Vite defines the version at build time; Vitest doesn't use that config. It isn't the real
  // version, so the footer can only match by reading the constant.
  vi.stubGlobal('__VERSION__', '9.8.7');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('shows the product name as the page heading and the shared-list line', async () => {
  stubFetch(() => json({ todos: [] }));
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(productName);
  expect(
    screen.getByText(
      "One list, shared with everyone who has this link. It's emptied on every deploy.",
    ),
  ).toBeTruthy();
  await screen.findByText('No todos yet.');
});

test('says "No todos yet." when the list is empty', async () => {
  stubFetch(() => json({ todos: [] }));
  render(<App />);
  expect(await screen.findByText('No todos yet.')).toBeTruthy();
  expect(screen.queryByRole('list', { name: 'Todos' })).toBeNull();
});

test('lists every todo in the order given, with done todos in <s> and tags as text', async () => {
  stubFetch(() =>
    json({ todos: [todo('b', 'Second', ['home', 'work']), todo('a', 'First', [], true)] }),
  );
  render(<App />);
  const items = within(await screen.findByRole('list', { name: 'Todos' })).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]?.textContent).toContain('Second');
  expect(items[0]?.textContent).toContain('home');
  expect(items[0]?.textContent).toContain('work');
  expect(items[0]?.querySelector('s')).toBeNull();
  expect(items[1]?.querySelector('s')?.textContent).toBe('First');
});

test('renders todo text and tags as text, never as HTML', async () => {
  stubFetch(() => json({ todos: [todo('a', '<img src=x onerror=alert(1)>', ['<b>'])] }));
  const { container } = render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('b')).toBeNull();
  expect(screen.getByRole('listitem').textContent).toContain('<img src=x onerror=alert(1)>');
});

test('shows an alert with Try again when loading fails, and Try again loads the list', async () => {
  let calls = 0;
  stubFetch(() => {
    calls += 1;
    return calls === 1
      ? json({ error: 'internal error', message: MESSAGES.internal }, 500)
      : json({ todos: [todo('a', 'Buy milk')] });
  });
  render(<App />);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(MESSAGES.internal);
  expect(screen.queryByText('No todos yet.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Buy milk')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('adds a todo: validates nothing wrong, posts cleaned values, clears the form, reloads', async () => {
  let todos: Todo[] = [];
  const fetchStub = stubFetch((_url, init) => {
    if (init?.method === 'POST') {
      todos = [todo('n', 'Buy milk', ['home', 'work']), ...todos];
      return json({ todo: todos[0] }, 201);
    }
    return json({ todos });
  });
  render(<App />);
  await screen.findByText('No todos yet.');
  fillAndSubmit('  Buy milk ', 'Home, work, home,');
  await screen.findByRole('list', { name: 'Todos' });
  const [call] = posts(fetchStub);
  const [url, init] = call ?? [];
  expect(url).toBe('/api/todos');
  expect(JSON.parse(String(init?.body))).toEqual({ text: 'Buy milk', tags: ['home', 'work'] });
  expect((screen.getByRole('textbox', { name: 'Todo' }) as HTMLInputElement).value).toBe('');
  expect(
    (screen.getByRole('textbox', { name: 'Tags (comma-separated)' }) as HTMLInputElement).value,
  ).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('pressing Enter in the form submits it', async () => {
  const fetchStub = stubFetch((_url, init) =>
    init?.method === 'POST' ? json({ todo: todo('n', 'Hi') }, 201) : json({ todos: [] }),
  );
  render(<App />);
  await screen.findByText('No todos yet.');
  const input = screen.getByRole('textbox', { name: 'Todo' });
  await userEvent.type(input, 'Hi{Enter}');
  await waitFor(() => expect(posts(fetchStub)).toHaveLength(1));
});

test.each([
  ['', '', 'Write something for the todo.'],
  ['a'.repeat(201), '', 'A todo can be at most 200 characters.'],
  ['ok', 'a,b,c,d,e,f', 'A todo can have at most 5 tags.'],
  [
    'ok',
    'bad tag!',
    'Tag "bad tag!" must be 1–20 letters, digits or hyphens, starting with a letter or digit.',
  ],
])('shows the broken rule and sends nothing: %#', async (text, tags, message) => {
  const fetchStub = stubFetch(() => json({ todos: [] }));
  render(<App />);
  await screen.findByText('No todos yet.');
  fillAndSubmit(text, tags);
  expect((await screen.findByRole('alert')).textContent).toBe(message);
  expect(posts(fetchStub)).toHaveLength(0);
});

test('a 409 shows the list-full message together with the reloaded list', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'POST') return json({ error: 'full', message: MESSAGES.listFull }, 409);
    loads += 1;
    return json({ todos: loads === 1 ? [] : [todo('a', 'Someone else added this')] });
  });
  render(<App />);
  await screen.findByText('No todos yet.');
  fillAndSubmit('One more', 'x');
  expect((await screen.findByRole('alert')).textContent).toBe(
    'The list is full (50 todos). Delete one first.',
  );
  expect(await screen.findByText('Someone else added this')).toBeTruthy();
});

test('a failed add still reloads the list, and a failed reload keeps the list with the load alert', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'POST') return json({ error: 'full', message: MESSAGES.listFull }, 409);
    loads += 1;
    return loads === 1
      ? json({ todos: [todo('a', 'Kept')] })
      : json({ error: 'internal error', message: MESSAGES.internal }, 500);
  });
  render(<App />);
  await screen.findByText('Kept');
  fillAndSubmit('New', '');
  await screen.findByRole('button', { name: 'Try again' });
  expect(screen.getByText('Kept')).toBeTruthy();
  const alerts = screen.getAllByRole('alert').map((a) => a.textContent);
  expect(alerts).toContain(MESSAGES.listFull);
  expect(alerts.some((text) => text?.includes(MESSAGES.internal))).toBe(true);
});

test('a network failure when adding shows the network message', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'POST') throw new TypeError('Failed to fetch');
    loads += 1;
    return json({ todos: [] });
  });
  render(<App />);
  await screen.findByText('No todos yet.');
  fillAndSubmit('New', '');
  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.network);
  await waitFor(() => expect(loads).toBe(2));
});

test('Try again after a reload failure loads the list again', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'POST') return json({ todo: todo('n', 'x') }, 201);
    loads += 1;
    return loads === 2
      ? json({ error: 'internal error', message: MESSAGES.internal }, 500)
      : json({ todos: [todo('a', loads === 1 ? 'Old' : 'Fresh')] });
  });
  render(<App />);
  await screen.findByText('Old');
  fillAndSubmit('x', '');
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Fresh')).toBeTruthy();
});

/** A tiny in-memory API: GET lists, POST adds on top, PATCH ticks, DELETE removes. */
function fakeServer(initial: Todo[]) {
  const state = { todos: initial };
  const fetchStub = stubFetch((url, init) => {
    const id = url.startsWith('/api/todos/') ? decodeURIComponent(url.slice(11)) : undefined;
    if (init?.method === 'PATCH') {
      const found = state.todos.find((t) => t.id === id);
      if (!found) return json({ error: 'not found', message: MESSAGES.todoNotFound }, 404);
      found.done = (JSON.parse(String(init.body)) as { done: boolean }).done;
      return json({ todo: found });
    }
    if (init?.method === 'DELETE') {
      state.todos = state.todos.filter((t) => t.id !== id);
      return new Response(null, { status: 204 });
    }
    if (init?.method === 'POST') {
      const added = todo('new', 'Added', ['fresh']);
      state.todos = [added, ...state.todos];
      return json({ todo: added }, 201);
    }
    return json({ todos: state.todos });
  });
  return { state, fetchStub };
}

function calls(fetchStub: ReturnType<typeof stubFetch>, method: string) {
  return fetchStub.mock.calls.filter(([, init]) => init?.method === method);
}

function filterBar() {
  return screen.getByRole('group', { name: 'Filter by tag' });
}

function itemTexts() {
  return within(screen.getByRole('list', { name: 'Todos' }))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('s, span')?.textContent);
}

test('every todo has a checkbox and a Delete button named after its text', async () => {
  fakeServer([todo('a', 'Buy milk', [], true), todo('b', 'Walk dog')]);
  render(<App />);
  const done = (await screen.findByRole('checkbox', {
    name: 'Mark Buy milk done',
  })) as HTMLInputElement;
  expect(done.checked).toBe(true);
  expect(
    (screen.getByRole('checkbox', { name: 'Mark Walk dog done' }) as HTMLInputElement).checked,
  ).toBe(false);
  expect(screen.getByRole('button', { name: 'Delete Buy milk' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete Walk dog' })).toBeTruthy();
});

test('ticking a todo patches done true, reloads and shows the text struck through', async () => {
  const { fetchStub } = fakeServer([todo('a', 'Buy milk')]);
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Buy milk done' }));
  await waitFor(() =>
    expect(screen.getByRole('listitem').querySelector('s')?.textContent).toBe('Buy milk'),
  );
  const [[url, init]] = calls(fetchStub, 'PATCH') as [[string, RequestInit]];
  expect(url).toBe('/api/todos/a');
  expect(JSON.parse(String(init.body))).toEqual({ done: true });
  expect(screen.queryByRole('alert')).toBeNull();
});

test('unticking a done todo patches done false and reloads', async () => {
  const { fetchStub } = fakeServer([todo('a', 'Buy milk', [], true)]);
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Buy milk done' }));
  await waitFor(() => expect(screen.getByRole('listitem').querySelector('s')).toBeNull());
  const [[, init]] = calls(fetchStub, 'PATCH') as [[string, RequestInit]];
  expect(JSON.parse(String(init.body))).toEqual({ done: false });
});

test('a checkbox can be ticked with the keyboard', async () => {
  const { fetchStub } = fakeServer([todo('a', 'Buy milk')]);
  render(<App />);
  const box = await screen.findByRole('checkbox', { name: 'Mark Buy milk done' });
  box.focus();
  await userEvent.keyboard(' ');
  await waitFor(() => expect(calls(fetchStub, 'PATCH')).toHaveLength(1));
});

test('deleting a todo sends DELETE, reloads and removes it', async () => {
  const { fetchStub } = fakeServer([todo('a', 'Buy milk'), todo('b', 'Walk dog')]);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Buy milk' }));
  await waitFor(() => expect(screen.queryByText('Buy milk')).toBeNull());
  expect(screen.getByText('Walk dog')).toBeTruthy();
  expect(calls(fetchStub, 'DELETE')[0]?.[0]).toBe('/api/todos/a');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a Delete button can be pressed with the keyboard', async () => {
  const { fetchStub } = fakeServer([todo('a', 'Buy milk')]);
  render(<App />);
  const button = await screen.findByRole('button', { name: 'Delete Buy milk' });
  button.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(calls(fetchStub, 'DELETE')).toHaveLength(1));
});

test('deleting a todo someone else already deleted removes it without an error', async () => {
  const { state } = fakeServer([todo('a', 'Buy milk'), todo('b', 'Walk dog')]);
  render(<App />);
  await screen.findByText('Buy milk');
  state.todos = state.todos.filter((t) => t.id !== 'a'); // deleted elsewhere
  fireEvent.click(screen.getByRole('button', { name: 'Delete Buy milk' }));
  await waitFor(() => expect(screen.queryByText('Buy milk')).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
});

test('ticking a todo someone else deleted shows nothing, and the list reloads without it', async () => {
  const { state } = fakeServer([todo('a', 'Buy milk'), todo('b', 'Walk dog')]);
  render(<App />);
  await screen.findByText('Buy milk');
  state.todos = state.todos.filter((t) => t.id !== 'a');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Buy milk done' }));
  await waitFor(() => expect(screen.queryByText('Buy milk')).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a failed tick shows its message in the alert and still reloads', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'PATCH')
      return json({ error: 'internal error', message: MESSAGES.internal }, 500);
    loads += 1;
    return json({ todos: [todo('a', loads === 1 ? 'Old' : 'Fresh')] });
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Old done' }));
  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.internal);
  expect(await screen.findByText('Fresh')).toBeTruthy();
});

test('a failed delete shows the network message and still reloads', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'DELETE') throw new TypeError('Failed to fetch');
    loads += 1;
    return json({ todos: [todo('a', loads === 1 ? 'Old' : 'Fresh')] });
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Old' }));
  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.network);
  expect(await screen.findByText('Fresh')).toBeTruthy();
});

test('a delete that gets a 404 shows the route message in the alert and still reloads', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'DELETE')
      return json({ error: 'not found', message: MESSAGES.routeNotFound }, 404);
    loads += 1;
    return json({ todos: [todo('a', loads === 1 ? 'Old' : 'Fresh')] });
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Old' }));
  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.routeNotFound);
  expect(await screen.findByText('Fresh')).toBeTruthy();
});

test('the filter bar holds All and each tag in use once, alphabetically', async () => {
  fakeServer([todo('a', 'One', ['work', 'home']), todo('b', 'Two', ['home', 'alpha'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  const names = within(filterBar())
    .getAllByRole('button')
    .map((b) => b.textContent);
  expect(names).toEqual(['All', 'alpha', 'home', 'work']);
  expect(
    within(filterBar()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

test('a todo shows its tags as buttons inside its listitem', async () => {
  fakeServer([todo('a', 'One', ['work', 'home'])]);
  render(<App />);
  const item = await screen.findByRole('listitem');
  expect(within(item).getByRole('button', { name: 'work' })).toBeTruthy();
  expect(within(item).getByRole('button', { name: 'home' })).toBeTruthy();
});

test('clicking a tag in the filter bar shows only its todos and marks it pressed', async () => {
  fakeServer([
    todo('a', 'One', ['work']),
    todo('b', 'Two', ['home']),
    todo('c', 'Three', ['work', 'home']),
  ]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(itemTexts()).toEqual(['One', 'Three']);
  expect(
    within(filterBar()).getByRole('button', { name: 'work' }).getAttribute('aria-pressed'),
  ).toBe('true');
  expect(
    within(filterBar()).getByRole('button', { name: 'home' }).getAttribute('aria-pressed'),
  ).toBe('false');
  expect(
    within(filterBar()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
  ).toBe('false');
});

test('clicking a tag on a todo filters too, and clicking it again shows all', async () => {
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  const first = await screen.findAllByRole('listitem');
  fireEvent.click(within(first[1] as HTMLElement).getByRole('button', { name: 'home' }));
  expect(itemTexts()).toEqual(['Two']);
  const only = screen.getByRole('listitem');
  const pressed = within(only).getByRole('button', { name: 'home' });
  expect(pressed.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(pressed);
  expect(itemTexts()).toEqual(['One', 'Two']);
});

test('All clears the filter', async () => {
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'All' }));
  expect(itemTexts()).toEqual(['One', 'Two']);
});

test('the filter goes back to All when deleting the last todo with the chosen tag', async () => {
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
  await waitFor(() => expect(itemTexts()).toEqual(['Two']));
  expect(within(filterBar()).queryByRole('button', { name: 'work' })).toBeNull();
  expect(
    within(filterBar()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

test('a tag that comes back later is not filtered on again after the reset', async () => {
  const { state } = fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
  await waitFor(() => expect(itemTexts()).toEqual(['Two']));
  state.todos = [todo('c', 'Three', ['work']), ...state.todos];
  fireEvent.click(screen.getByRole('button', { name: 'Delete Two' }));
  await waitFor(() => expect(screen.queryByText('Two')).toBeNull());
  expect(itemTexts()).toEqual(['Three']);
  expect(
    within(filterBar()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

test('adding a todo puts the filter back to All', async () => {
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(itemTexts()).toEqual(['One']);
  fillAndSubmit('Added', 'fresh');
  await waitFor(() => expect(itemTexts()).toEqual(['Added', 'One', 'Two']));
  expect(
    within(filterBar()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

test('a failed add keeps the filter', async () => {
  stubFetch((_url, init) =>
    init?.method === 'POST'
      ? json({ error: 'full', message: MESSAGES.listFull }, 409)
      : json({ todos: [todo('a', 'One', ['work']), todo('b', 'Two', ['home'])] }),
  );
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  fillAndSubmit('More', '');
  await screen.findByRole('alert');
  expect(itemTexts()).toEqual(['One']);
});

test('a failed reload keeps the filter and the list', async () => {
  let loads = 0;
  stubFetch((_url, init) => {
    if (init?.method === 'PATCH') return json({ todo: todo('a', 'One', ['work'], true) });
    loads += 1;
    return loads === 1
      ? json({ todos: [todo('a', 'One', ['work']), todo('b', 'Two', ['home'])] })
      : json({ error: 'internal error', message: MESSAGES.internal }, 500);
  });
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark One done' }));
  await screen.findByRole('button', { name: 'Try again' });
  expect(itemTexts()).toEqual(['One']);
});

test('tags and text with markup are plain button and label text', async () => {
  fakeServer([todo('a', '<b>x</b>', ['<i>'])]);
  const { container } = render(<App />);
  await screen.findByRole('checkbox', { name: 'Mark <b>x</b> done' });
  expect(screen.getByRole('button', { name: 'Delete <b>x</b>' })).toBeTruthy();
  expect(within(filterBar()).getByRole('button', { name: '<i>' })).toBeTruthy();
  expect(container.querySelector('b, i')).toBeNull();
});

const serverError = () => json({ error: 'internal error', message: MESSAGES.internal }, 500);

test('a failing list load is reported to Sentry as todos.list', async () => {
  stubFetch(serverError);
  render(<App />);
  await screen.findByRole('button', { name: 'Try again' });
  expect(reportError).toHaveBeenCalledTimes(1);
  expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), 'todos.list');
});

test('a failing add is reported to Sentry as todos.add', async () => {
  stubFetch((_url, init) => (init?.method === 'POST' ? serverError() : json({ todos: [] })));
  render(<App />);
  await screen.findByText('No todos yet.');
  fillAndSubmit('New', '');
  await screen.findByRole('alert');
  expect(reportError).toHaveBeenCalledTimes(1);
  expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), 'todos.add');
});

test('a failing tick is reported as todos.tick and a failing delete as todos.delete', async () => {
  stubFetch((_url, init) => {
    if (init?.method === 'PATCH') return serverError();
    if (init?.method === 'DELETE') throw new TypeError('Failed to fetch');
    return json({ todos: [todo('a', 'Old')] });
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Old done' }));
  await waitFor(() => expect(reportError).toHaveBeenCalledWith(expect.anything(), 'todos.tick'));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Old' }));
  await waitFor(() => expect(reportError).toHaveBeenCalledWith(expect.anything(), 'todos.delete'));
});

test('a tick on a todo someone else deleted is not reported', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PATCH'
      ? json({ error: 'not found', message: MESSAGES.todoNotFound }, 404)
      : json({ todos: [todo('a', 'Old')] }),
  );
  render(<App />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark Old done' }));
  await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(1));
  expect(reportError).not.toHaveBeenCalled();
});

test('the done count reads 0 of 3 done when nothing is done', async () => {
  fakeServer([todo('a', 'One'), todo('b', 'Two'), todo('c', 'Three')]);
  render(<App />);
  expect(await screen.findByText('0 of 3 done')).toBeTruthy();
});

test('the done count reads 1 of 3 done when some are done, below the filter bar', async () => {
  fakeServer([todo('a', 'One', [], true), todo('b', 'Two'), todo('c', 'Three')]);
  render(<App />);
  const line = await screen.findByText('1 of 3 done');
  expect(filterBar().compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the done count reads 2 of 2 done when all are done', async () => {
  fakeServer([todo('a', 'One', [], true), todo('b', 'Two', [], true)]);
  render(<App />);
  expect(await screen.findByText('2 of 2 done')).toBeTruthy();
});

test('choosing a tag leaves the done count unchanged', async () => {
  fakeServer([todo('a', 'One', ['work'], true), todo('b', 'Two', ['home']), todo('c', 'Three')]);
  render(<App />);
  await screen.findByText('1 of 3 done');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'home' }));
  expect(itemTexts()).toEqual(['Two']);
  expect(screen.getByText('1 of 3 done')).toBeTruthy();
});

test('the done count is not shown with no todos', async () => {
  fakeServer([]);
  render(<App />);
  await screen.findByText('No todos yet.');
  expect(screen.queryByText(/ done$/)).toBeNull();
});

test('the done count follows every tick, untick, add and delete', async () => {
  fakeServer([todo('a', 'One'), todo('b', 'Two')]);
  render(<App />);
  await screen.findByText('0 of 2 done');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark One done' }));
  await screen.findByText('1 of 2 done');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark One done' }));
  await screen.findByText('0 of 2 done');
  fillAndSubmit('Added', 'fresh');
  await screen.findByText('0 of 3 done');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Two done' }));
  await screen.findByText('1 of 3 done');
  fireEvent.click(screen.getByRole('button', { name: 'Delete Two' }));
  await screen.findByText('0 of 2 done');
});

function setUrl(url: string) {
  window.history.replaceState(null, '', url);
}

function pressed(name: string) {
  return within(filterBar()).getByRole('button', { name }).getAttribute('aria-pressed');
}

test('choosing a tag sets ?tag= with history.replaceState, keeping the rest of the URL', async () => {
  setUrl('/?a=1&b=x%20y#top');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  const replace = vi.spyOn(window.history, 'replaceState');
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?a=1&b=x%20y&tag=work');
  expect(window.location.hash).toBe('#top');
  expect(replace).toHaveBeenCalled();
  replace.mockRestore();
});

test('choosing All, or the chosen tag again, removes tag and nothing else', async () => {
  setUrl('/?a=1');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?a=1&tag=work');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'All' }));
  expect(window.location.search).toBe('?a=1');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'home' }));
  expect(window.location.search).toBe('?a=1&tag=home');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'home' }));
  expect(window.location.search).toBe('?a=1');
});

test('choosing the only tag leaves no ? behind when removed', async () => {
  setUrl('/');
  fakeServer([todo('a', 'One', ['work'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?tag=work');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('');
  expect(window.location.href.endsWith('?')).toBe(false);
});

test('opening with ?tag= shows only that tag once loaded, with the tag pressed', async () => {
  setUrl('/?tag=work');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  expect(itemTexts()).toEqual(['One']);
  expect(pressed('work')).toBe('true');
  expect(pressed('All')).toBe('false');
  expect(window.location.search).toBe('?tag=work');
});

test('a tag that breaks the tag rule is ignored and removed from the URL', async () => {
  setUrl('/?tag=%3Ci%3E&a=1');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  expect(itemTexts()).toEqual(['One', 'Two']);
  expect(pressed('All')).toBe('true');
  expect(window.location.search).toBe('?a=1');
});

test('a valid tag that no todo has is ignored and removed from the URL', async () => {
  setUrl('/?tag=gone');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  expect(itemTexts()).toEqual(['One', 'Two']);
  expect(pressed('All')).toBe('true');
  expect(window.location.search).toBe('');
});

test('tag is removed from the URL when its last todo is deleted', async () => {
  setUrl('/');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?tag=work');
  fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
  await waitFor(() => expect(itemTexts()).toEqual(['Two']));
  expect(pressed('All')).toBe('true');
  expect(window.location.search).toBe('');
});

test('tag is removed from the URL when a todo is added', async () => {
  setUrl('/');
  fakeServer([todo('a', 'One', ['work']), todo('b', 'Two', ['home'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?tag=work');
  fillAndSubmit('Added', 'fresh');
  await waitFor(() => expect(itemTexts()).toEqual(['Added', 'One', 'Two']));
  expect(window.location.search).toBe('');
});

test('a failed first load keeps ?tag= in the URL', async () => {
  setUrl('/?tag=work');
  stubFetch(() => json({ error: 'x', message: 'Down' }, 500));
  render(<App />);
  await screen.findByRole('alert');
  expect(window.location.search).toBe('?tag=work');
});

test('a query key that is not valid percent-encoding is left alone', async () => {
  setUrl('/?%E0%A4%A=1');
  fakeServer([todo('a', 'One', ['work'])]);
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?%E0%A4%A=1&tag=work');
  fireEvent.click(within(filterBar()).getByRole('button', { name: 'work' }));
  expect(window.location.search).toBe('?%E0%A4%A=1');
});

function expectVersionFooter() {
  const footer = screen.getByRole('contentinfo');
  expect(footer.textContent).toBe('v9.8.7');
  expect(screen.getByRole('main').nextElementSibling).toBe(footer);
}

test('the footer shows the version while the list is loading', () => {
  const fetchStub = stubFetch(() => new Promise<Response>(() => {}));
  render(<App />);
  expectVersionFooter();
  expect(screen.queryByText('No todos yet.')).toBeNull();
  expect(screen.queryByRole('list', { name: 'Todos' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(fetchStub).toHaveBeenCalledTimes(1);
});

test('the footer shows the version when the list is empty', async () => {
  stubFetch(() => json({ todos: [] }));
  render(<App />);
  await screen.findByText('No todos yet.');
  expectVersionFooter();
});

test('the footer shows the version when there are todos', async () => {
  stubFetch(() => json({ todos: [todo('a', 'Buy milk', ['home'])] }));
  render(<App />);
  await screen.findByRole('list', { name: 'Todos' });
  expectVersionFooter();
});

test('the footer shows the version when the list cannot be loaded', async () => {
  stubFetch(() => json({ error: 'internal error', message: MESSAGES.internal }, 500));
  render(<App />);
  await screen.findByRole('alert');
  expectVersionFooter();
});
