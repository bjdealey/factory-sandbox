import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { release } from '../../../scripts/release.ts';
import { LIMITS, MESSAGES, type Todo } from '@factory-sandbox/shared';
import { createApp } from './app.ts';
import {
  createTodoStore,
  loadStarterTodos,
  STARTER_URL,
  STARTER_MAX,
  type TodoStore,
} from './todos.ts';

describe('/healthz', () => {
  test('reports the release it runs, and is never cached', async () => {
    const app = createApp({
      release: { sha: 'abc123', version: '1.2.3', environment: 'test' },
    });
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'ok', sha: 'abc123', version: '1.2.3' });
  });
});

const testRelease = { sha: 'x', version: '0.0.0', environment: 'test' };

/** A fresh app and store per test, with ids todo-1, todo-2... and a clock that never moves. */
function build(options: { onError?: (error: unknown) => void; store?: TodoStore } = {}) {
  let n = 0;
  const store =
    options.store ??
    createTodoStore({
      now: () => new Date('2026-12-17T10:00:00.000Z'),
      newId: () => `todo-${++n}`,
    });
  return { app: createApp({ release: testRelease, store, onError: options.onError }), store };
}

const send = (app: ReturnType<typeof build>['app'], method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('/api', () => {
  test('404s unknown API paths as JSON with a message, and /api/hello is gone', async () => {
    const { app } = build();
    for (const path of ['/api/nope', '/api/hello']) {
      const missing = await app.request(path);
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({
        error: 'not found',
        message: MESSAGES.routeNotFound,
      });
    }
  });

  test('every /api response is never cached', async () => {
    const { app } = build();
    const responses = [
      await send(app, 'GET', '/api/todos'),
      await send(app, 'POST', '/api/todos', { text: 'a', tags: [] }),
      await send(app, 'POST', '/api/todos', { text: '', tags: [] }),
      await send(app, 'PATCH', '/api/todos/todo-1', { done: true }),
      await send(app, 'PATCH', '/api/todos/nope', { done: true }),
      await send(app, 'DELETE', '/api/todos/todo-1'),
      await send(app, 'POST', '/api/todos', 'x'.repeat(LIMITS.maxBodyBytes + 1)),
      await send(app, 'GET', '/api/nope'),
    ];
    for (const res of responses) expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('a 500 under /api is never cached either', async () => {
    const broken: TodoStore = {
      ...createTodoStore(),
      list: () => {
        throw new Error('secret detail');
      },
    };
    const { app } = build({ store: broken });
    const res = await app.request('/api/todos');
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'internal error', message: MESSAGES.internal });
  });

  test('reports errors and hides their details', async () => {
    const seen: unknown[] = [];
    const { app } = build({ onError: (e) => seen.push(e) });
    // Routes added after createApp come after its /api/* catch-all, so use another path.
    app.get('/boom', () => {
      throw new Error('secret detail');
    });
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal error', message: MESSAGES.internal });
    expect(seen).toHaveLength(1);
  });
});

describe('GET /api/debug-sentry', () => {
  test('throws a fixed test error to onError and answers the normal 500 JSON', async () => {
    const seen: unknown[] = [];
    const { app } = build({ onError: (e) => seen.push(e) });
    const res = await app.request('/api/debug-sentry');
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'internal error', message: MESSAGES.internal });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeInstanceOf(Error);
    expect((seen[0] as Error).message).toBe('Sentry test event from /api/debug-sentry');
  });

  test('is off in production: a plain 404 and nothing reported', async () => {
    const seen: unknown[] = [];
    const app = createApp({
      release: { ...testRelease, environment: 'production' },
      onError: (e) => seen.push(e),
    });
    const res = await app.request('/api/debug-sentry');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found', message: MESSAGES.routeNotFound });
    expect(seen).toHaveLength(0);
  });
});

describe('GET /api/todos', () => {
  test('is empty at first', async () => {
    const { app } = build();
    const res = await send(app, 'GET', '/api/todos');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ todos: [] });
  });

  test('lists newest first, even within the same millisecond', async () => {
    const { app } = build();
    for (const text of ['first', 'second', 'third']) {
      await send(app, 'POST', '/api/todos', { text, tags: [] });
    }
    const { todos } = (await (await send(app, 'GET', '/api/todos')).json()) as { todos: Todo[] };
    expect(todos.map((t) => t.text)).toEqual(['third', 'second', 'first']);
  });
});

describe('POST /api/todos', () => {
  test('creates a cleaned todo', async () => {
    const { app } = build();
    const res = await send(app, 'POST', '/api/todos', {
      text: '  Buy milk ',
      tags: ['Home', 'home'],
      done: true,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      todo: {
        id: 'todo-1',
        text: 'Buy milk',
        tags: ['home'],
        done: false,
        createdAt: '2026-12-17T10:00:00.000Z',
      },
    });
    expect(await (await send(app, 'GET', '/api/todos')).json()).toMatchObject({
      todos: [{ id: 'todo-1' }],
    });
  });

  test('400s with the validator message', async () => {
    const { app } = build();
    const res = await send(app, 'POST', '/api/todos', { text: '  ', tags: [] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'invalid',
      message: 'Write something for the todo.',
    });
  });

  test('400s a body that is not JSON, and a missing body', async () => {
    const { app } = build();
    for (const body of ['{nope', undefined]) {
      const res = await send(app, 'POST', '/api/todos', body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: 'invalid',
        message: 'Send a JSON object with text and tags.',
      });
    }
  });

  test('accepts the 50th todo and 409s the 51st, adding nothing', async () => {
    const { app, store } = build();
    for (let i = 1; i <= LIMITS.maxTodos; i++) {
      expect((await send(app, 'POST', '/api/todos', { text: `t${i}`, tags: [] })).status).toBe(201);
    }
    const res = await send(app, 'POST', '/api/todos', { text: 'one too many', tags: [] });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'full', message: MESSAGES.listFull });
    expect(store.list()).toHaveLength(LIMITS.maxTodos);
  });

  test('accepts a body of exactly 4096 bytes and 413s one byte more', async () => {
    const { app } = build();
    const pad = (size: number) => {
      const head = '{"text":"x","tags":[],"pad":"';
      const tail = '"}';
      return head + 'p'.repeat(size - head.length - tail.length) + tail;
    };
    expect((await send(app, 'POST', '/api/todos', pad(LIMITS.maxBodyBytes))).status).toBe(201);
    const res = await send(app, 'POST', '/api/todos', pad(LIMITS.maxBodyBytes + 1));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'too large', message: MESSAGES.tooLarge });
  });
});

describe('PATCH /api/todos/:id', () => {
  test('sets done, and the same value again is fine', async () => {
    const { app } = build();
    await send(app, 'POST', '/api/todos', { text: 'a', tags: ['x'] });
    for (const done of [true, true, false]) {
      const res = await send(app, 'PATCH', '/api/todos/todo-1', { done });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        todo: {
          id: 'todo-1',
          text: 'a',
          tags: ['x'],
          done,
          createdAt: '2026-12-17T10:00:00.000Z',
        },
      });
    }
  });

  test('400s without a boolean done, or a body that is not JSON', async () => {
    const { app } = build();
    await send(app, 'POST', '/api/todos', { text: 'a', tags: [] });
    for (const body of [{ done: 'yes' }, {}, '{nope']) {
      const res = await send(app, 'PATCH', '/api/todos/todo-1', body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: 'invalid',
        message: 'Send a JSON object with done set to true or false.',
      });
    }
  });

  test('404s an unknown id', async () => {
    const { app } = build();
    const res = await send(app, 'PATCH', '/api/todos/nope', { done: true });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found', message: MESSAGES.todoNotFound });
  });

  test('413s a body over 4096 bytes', async () => {
    const { app } = build();
    const res = await send(app, 'PATCH', '/api/todos/todo-1', ' '.repeat(LIMITS.maxBodyBytes + 1));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'too large', message: MESSAGES.tooLarge });
  });
});

describe('DELETE /api/todos/:id', () => {
  test('204s with no body for a known id and again for an unknown one', async () => {
    const { app, store } = build();
    await send(app, 'POST', '/api/todos', { text: 'a', tags: [] });
    for (const id of ['todo-1', 'todo-1', 'never-existed']) {
      const res = await send(app, 'DELETE', `/api/todos/${id}`);
      expect(res.status).toBe(204);
      expect(await res.text()).toBe('');
    }
    expect(store.list()).toEqual([]);
  });
});

describe('createApp default store', () => {
  test('starts empty and keeps what is added', async () => {
    const app = createApp({ release: testRelease });
    await send(app, 'POST', '/api/todos', { text: 'a', tags: [] });
    const { todos } = (await (await send(app, 'GET', '/api/todos')).json()) as { todos: Todo[] };
    expect(todos).toHaveLength(1);
    expect(todos[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    const other = createApp({ release: testRelease });
    expect(await (await send(other, 'GET', '/api/todos')).json()).toEqual({ todos: [] });
  });
});

describe('createTodoStore', () => {
  test('hands out copies, so callers cannot change it', () => {
    const store = createTodoStore();
    const added = store.add({ text: 'a', tags: ['x'] });
    if (!added.ok) throw new Error('should fit');
    added.todo.tags.push('hacked');
    store.list()[0]?.tags.push('hacked');
    expect(store.list()[0]?.tags).toEqual(['x']);
  });

  test('setDone and remove ignore unknown ids', () => {
    const store = createTodoStore();
    expect(store.setDone('nope', true)).toBeUndefined();
    store.remove('nope');
    expect(store.list()).toEqual([]);
  });
});

describe('release()', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-'));
  const info = pathToFileURL(join(dir, 'build-info.json'));
  const railway = { RAILWAY_GIT_COMMIT_SHA: 'railway1', RAILWAY_ENVIRONMENT_NAME: 'staging' };

  test('is dev in development with nothing to go on', () => {
    expect(release({}, info)).toMatchObject({ sha: 'dev', environment: 'development' });
  });

  test('uses build-info.json for release.yml builds (railway up sets no commit)', () => {
    writeFileSync(
      info,
      JSON.stringify({ sha: 'ci1', version: '9.9.9', environment: 'production' }),
    );
    expect(release({ RAILWAY_ENVIRONMENT_NAME: 'production' }, info)).toEqual({
      sha: 'ci1',
      version: '9.9.9',
      environment: 'production',
    });
  });

  test('prefers Railway’s commit on GitHub-triggered deploys, even if build-info.json exists', () => {
    writeFileSync(info, JSON.stringify({ sha: 'stale', environment: 'production' }));
    expect(release(railway, info)).toMatchObject({ sha: 'railway1', environment: 'staging' });
  });
});

describe('starter todos', () => {
  const reply = (body: unknown, init?: ResponseInit) =>
    vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(typeof body === 'string' ? body : JSON.stringify(body), init),
    );

  test('fetches the starter list from its URL', async () => {
    const fetchStub = reply([]);
    await loadStarterTodos(createTodoStore(), { fetch: fetchStub });
    expect(STARTER_URL).toBe('https://todos.invalid/starter.json');
    expect(fetchStub.mock.calls[0]?.[0]).toBe(STARTER_URL);
  });

  test('puts the starter todos in GET /api/todos right after startup', async () => {
    const { app, store } = build();
    await loadStarterTodos(store, {
      fetch: reply([
        { text: '  Buy milk ', tags: ['Home', 'home'] },
        { text: 'Ship it', tags: [] },
      ]),
    });
    const res = await send(app, 'GET', '/api/todos');
    const { todos } = (await res.json()) as { todos: Todo[] };
    expect(todos.map((todo) => [todo.text, todo.tags, todo.done])).toEqual([
      ['Ship it', [], false],
      ['Buy milk', ['home'], false],
    ]);
  });

  test('adds at most 10 entries', async () => {
    const store = createTodoStore();
    const entries = Array.from({ length: 12 }, (_, i) => ({ text: `todo ${i}`, tags: [] }));
    await loadStarterTodos(store, { fetch: reply(entries) });
    expect(STARTER_MAX).toBe(10);
    expect(store.list()).toHaveLength(10);
    expect(store.list().at(-1)?.text).toBe('todo 0');
  });

  test('applies the POST rules: invalid entries are skipped and reported, valid ones kept', async () => {
    const store = createTodoStore();
    const errors: unknown[] = [];
    await loadStarterTodos(store, {
      fetch: reply([
        { text: '', tags: [] },
        { text: 'x'.repeat(LIMITS.maxTextLength + 1), tags: [] },
        { text: 'bad tag', tags: ['Not Valid!'] },
        'nope',
        { text: 'fine', tags: ['ok'] },
      ]),
      onError: (error) => errors.push(error),
    });
    expect(store.list().map((todo) => todo.text)).toEqual(['fine']);
    expect(errors).toHaveLength(4);
  });

  test('stops when the list is full', async () => {
    const store = createTodoStore();
    for (let i = 0; i < LIMITS.maxTodos; i++) store.add({ text: `t${i}`, tags: [] });
    await loadStarterTodos(store, { fetch: reply([{ text: 'one more', tags: [] }]) });
    expect(store.list()).toHaveLength(LIMITS.maxTodos);
  });

  test.each([
    ['a network failure', vi.fn(async () => Promise.reject(new Error('ENOTFOUND')))],
    ['a non-2xx reply', reply('nope', { status: 503 })],
    ['a body that is not JSON', reply('<html>')],
    ['JSON that is not an array', reply({ text: 'x', tags: [] })],
  ])('starts with an empty list and reports %s', async (_name, fetchStub) => {
    const store = createTodoStore();
    const errors: unknown[] = [];
    await loadStarterTodos(store, { fetch: fetchStub, onError: (error) => errors.push(error) });
    expect(store.list()).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});
