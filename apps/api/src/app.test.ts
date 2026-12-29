import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, test } from 'vitest';
import { release } from '../../../scripts/release.ts';
import { LIMITS, MESSAGES, type Todo } from '@factory-sandbox/shared';
import { createApp } from './app.ts';
import { createTodoStore, type TodoStore } from './todos.ts';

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

describe('/api/debug-sentry', () => {
  const start = (environment: string) => {
    const seen: unknown[] = [];
    const clock = { ms: 1_000_000 };
    const app = createApp({
      release: { sha: 'x', version: '0.0.0', environment },
      onError: (e) => seen.push(e),
      now: () => clock.ms,
    });
    const send = async (query: string) => {
      const res = await app.request(`/api/debug-sentry${query}`, { method: 'POST' });
      return { status: res.status, body: (await res.json()) as unknown };
    };
    return { app, seen, clock, send };
  };

  test('reports one error, whose message holds only the id', async () => {
    const { app, seen, send } = start('staging');
    expect(await send('?id=12345678901234567890&note=hello')).toEqual({
      status: 202,
      body: { id: '12345678901234567890' },
    });
    expect(seen).toEqual([new Error('factory staging check 12345678901234567890')]);
    expect((await app.request('/api/debug-sentry?id=2')).status).toBe(404);
  });

  test('exists everywhere outside production', async () => {
    const { send } = start('development');
    expect((await send('?id=1')).status).toBe(202);
  });

  test("doesn't exist in production", async () => {
    const { seen, send } = start('production');
    expect(await send('?id=1')).toEqual({
      status: 404,
      body: { error: 'not found', message: MESSAGES.routeNotFound },
    });
    expect(seen).toEqual([]);
  });

  test('refuses an id that is not 1 to 20 digits, without using up a report', async () => {
    const { seen, send } = start('staging');
    for (const query of [
      '',
      '?id=',
      '?id=abc',
      '?id=1a',
      '?id=-1',
      '?id=1%0A',
      `?id=${'1'.repeat(21)}`,
    ]) {
      expect(await send(query), query).toEqual({ status: 400, body: { error: 'bad id' } });
    }
    expect(seen).toEqual([]);
    expect((await send('?id=1')).status).toBe(202);
  });

  test('accepts one report every 10 seconds, and 20 in all', async () => {
    const { seen, clock, send } = start('staging');
    const refused = { status: 429, body: { error: 'too many requests' } };
    expect((await send('?id=1')).status).toBe(202);
    clock.ms += 9_999;
    expect(await send('?id=2')).toEqual(refused);
    clock.ms += 1;
    expect((await send('?id=2')).status).toBe(202);
    for (let id = 3; id <= 20; id += 1) {
      clock.ms += 10_000;
      expect((await send(`?id=${id}`)).status).toBe(202);
    }
    clock.ms += 3_600_000;
    expect(await send('?id=21')).toEqual(refused);
    expect(seen).toHaveLength(20);
  });
});

describe('with the built page served', () => {
  /** An app serving a throwaway page, as it does on Railway. */
  function buildWithPage(options: { onError?: (error: unknown) => void; environment?: string }) {
    const dir = mkdtempSync(join(tmpdir(), 'web-dist-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>the page</title>');
    return createApp({
      release: { ...testRelease, environment: options.environment ?? 'test' },
      webDist: relative(process.cwd(), dir),
      onError: options.onError,
    });
  }

  test('GET /api/todos is JSON, not the page', async () => {
    const res = await buildWithPage({}).request('/api/todos');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ todos: [] });
  });

  test('POST /api/debug-sentry reaches its handler: JSON, not the page', async () => {
    const seen: unknown[] = [];
    const app = buildWithPage({ onError: (e) => seen.push(e) });
    const res = await app.request('/api/debug-sentry?id=7', { method: 'POST' });
    expect(res.status).toBe(202);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ id: '7' });
    expect(seen).toHaveLength(1);
  });

  test('an unknown /api path is a JSON 404, not the page', async () => {
    const res = await buildWithPage({}).request('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ error: 'not found', message: MESSAGES.routeNotFound });
  });

  test('any other path still gets the page', async () => {
    const res = await buildWithPage({}).request('/some/client/route');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('the page');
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

  test('with ?since, lists only the todos added at or after that time', async () => {
    const times = ['2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z'];
    const store = createTodoStore({ now: () => new Date(times.shift() ?? '') });
    const { app } = build({ store });
    for (const text of ['older', 'newer']) {
      await send(app, 'POST', '/api/todos', { text, tags: [] });
    }
    const res = await send(app, 'GET', '/api/todos?since=2026-12-02T00:00:00Z');
    expect(res.status).toBe(200);
    const { todos } = (await res.json()) as { todos: Todo[] };
    expect(todos.map((t) => t.text)).toEqual(['newer']);
  });

  test('400s a ?since that is not a time, and reports nothing', async () => {
    const seen: unknown[] = [];
    const { app } = build({ onError: (e) => seen.push(e) });
    for (const since of ['banana', '2026-13-45T99:00:00Z', '']) {
      const res = await send(app, 'GET', `/api/todos?since=${since}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid', message: MESSAGES.badSince });
    }
    expect(seen).toHaveLength(0);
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

describe('with the built page (webDist), as deployed', () => {
  const dist = mkdtempSync(join(tmpdir(), 'web-dist-'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Tagged Todos</title>');
  const built = () => createApp({ release: release(), webDist: dist });

  test('GET /api/todos answers JSON, not the page', async () => {
    const res = await built().request('/api/todos');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ todos: [] });
  });

  test('an unknown /api path is a JSON 404, not the page', async () => {
    const res = await built().request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found', message: MESSAGES.routeNotFound });
  });

  test('/healthz stays JSON, and other paths get the page', async () => {
    const app = built();
    const health = await app.request('/healthz');
    expect(health.headers.get('content-type')).toContain('application/json');
    for (const path of ['/', '/some/client/route']) {
      const page = await app.request(path);
      expect(page.status).toBe(200);
      expect(page.headers.get('content-type')).toContain('text/html');
      expect(await page.text()).toContain('Tagged Todos');
    }
  });
});
