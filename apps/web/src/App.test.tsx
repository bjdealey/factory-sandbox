// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MESSAGES, productName, type Todo } from '@factory-sandbox/shared';
import { App } from './App.tsx';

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
  vi.unstubAllGlobals();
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
  fireEvent.change(input, { target: { value: 'Hi' } });
  fireEvent.submit(input.closest('form') as HTMLFormElement);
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
