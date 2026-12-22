import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  LIMITS,
  MESSAGES,
  validateDonePatch,
  validateNewTodo,
  type ApiError,
} from '@factory-sandbox/shared';
import type { Release } from '../../../scripts/release.ts';
import { createTodoStore, type TodoStore } from './todos.ts';

export interface AppOptions {
  release: Release;
  /** The built SPA (apps/web/dist), relative to the working directory. Omit to serve no files. */
  webDist?: string;
  onError?: (error: unknown) => void;
  /** The todo list. Defaults to a new in-memory store; tests pass their own. */
  store?: TodoStore;
}

/** The body of a request, or undefined when it isn't JSON (the validators then reject it). */
async function readJson(request: { json(): Promise<unknown> }): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** The whole product behind one Railway service: /healthz, /api/* and the SPA. */
export function createApp({ release, webDist, onError, store = createTodoStore() }: AppOptions) {
  const app = new Hono();

  // Railway switches traffic to a new deploy only after this returns 2xx; the release smoke
  // check waits until it reports the SHA it just deployed.
  app.get('/healthz', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ status: 'ok', sha: release.sha, version: release.version });
  });

  const tooLarge = bodyLimit({
    maxSize: LIMITS.maxBodyBytes,
    onError: (c) =>
      c.json({ error: 'too large', message: MESSAGES.tooLarge } satisfies ApiError, 413),
  });

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });

  // ?since=<ISO time> lists only the todos added at or after it, for clients that poll.
  app.get('/api/todos', (c) => {
    const since = c.req.query('since');
    const todos = store.list();
    if (since === undefined) return c.json({ todos });
    const time = new Date(since);
    if (Number.isNaN(time.getTime())) {
      return c.json({ error: 'invalid', message: MESSAGES.badSince } satisfies ApiError, 400);
    }
    const from = time.toISOString();
    return c.json({ todos: todos.filter((todo) => todo.createdAt >= from) });
  });

  app.post('/api/todos', tooLarge, async (c) => {
    const checked = validateNewTodo(await readJson(c.req));
    if (!checked.ok) {
      return c.json({ error: 'invalid', message: checked.message } satisfies ApiError, 400);
    }
    const added = store.add(checked.value);
    if (!added.ok) {
      return c.json({ error: 'full', message: MESSAGES.listFull } satisfies ApiError, 409);
    }
    return c.json({ todo: added.todo }, 201);
  });

  app.patch('/api/todos/:id', tooLarge, async (c) => {
    const checked = validateDonePatch(await readJson(c.req));
    if (!checked.ok) {
      return c.json({ error: 'invalid', message: checked.message } satisfies ApiError, 400);
    }
    const todo = store.setDone(c.req.param('id'), checked.value.done);
    if (!todo) {
      return c.json({ error: 'not found', message: MESSAGES.todoNotFound } satisfies ApiError, 404);
    }
    return c.json({ todo });
  });

  app.delete('/api/todos/:id', (c) => {
    store.remove(c.req.param('id'));
    return c.body(null, 204);
  });

  // Lets Verify's observability check send a test event to Sentry. Off in production.
  if (release.environment !== 'production') {
    app.get('/api/debug-sentry', () => {
      throw new Error('Sentry test event from /api/debug-sentry');
    });
  }

  app.all('/api/*', (c) =>
    c.json({ error: 'not found', message: MESSAGES.routeNotFound } satisfies ApiError, 404),
  );

  // The page last: the API routes above (and their /api/* 404) must win, or a GET under /api
  // returns index.html instead of JSON.
  if (webDist) {
    app.use('/*', serveStatic({ root: webDist }));
    app.get('*', serveStatic({ path: `${webDist}/index.html` }));
  }

  app.onError((error, c) => {
    onError?.(error);
    if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
    return c.json({ error: 'internal error', message: MESSAGES.internal } satisfies ApiError, 500);
  });
  return app;
}
