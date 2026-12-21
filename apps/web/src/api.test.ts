import { afterEach, expect, test, vi } from 'vitest';
import { MESSAGES, type Todo } from '@factory-sandbox/shared';
import { ApiRequestError, addTodo, deleteTodo, listTodos, setDone } from './api.ts';

const todo: Todo = {
  id: 'a',
  text: 'Buy milk',
  tags: ['home'],
  done: false,
  createdAt: '2026-12-17T10:00:00.000Z',
};

function stubFetch(response: Response | Error) {
  const fetchStub = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function caught(promise: Promise<unknown>): Promise<ApiRequestError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiRequestError) return error;
    throw error;
  }
  throw new Error('expected the call to throw');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('listTodos returns the todos from GET /api/todos', async () => {
  const fetchStub = stubFetch(json({ todos: [todo] }));
  expect(await listTodos()).toEqual([todo]);
  expect(fetchStub).toHaveBeenCalledWith('/api/todos', undefined);
});

test('addTodo posts the todo as JSON and returns the stored one', async () => {
  const fetchStub = stubFetch(json({ todo }, 201));
  expect(await addTodo({ text: 'Buy milk', tags: ['home'] })).toEqual(todo);
  expect(fetchStub).toHaveBeenCalledWith('/api/todos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Buy milk', tags: ['home'] }),
  });
});

test('setDone patches the todo with the done flag and returns the stored one', async () => {
  const fetchStub = stubFetch(json({ todo: { ...todo, done: true } }));
  expect(await setDone('a b', true)).toEqual({ ...todo, done: true });
  expect(fetchStub).toHaveBeenCalledWith('/api/todos/a%20b', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ done: true }),
  });
});

test('setDone throws the body error and message on a 404', async () => {
  stubFetch(json({ error: 'not found', message: MESSAGES.todoNotFound }, 404));
  const error = await caught(setDone('a', true));
  expect(error.status).toBe(404);
  expect(error.code).toBe('not found');
  expect(error.message).toBe(MESSAGES.todoNotFound);
});

test('setDone with a 2xx body of the wrong shape gives internal error', async () => {
  stubFetch(json({ nope: true }));
  const error = await caught(setDone('a', false));
  expect(error.status).toBe(200);
  expect(error.code).toBe('internal error');
  expect(error.message).toBe(MESSAGES.internal);
});

test('setDone with a network failure gives the network message', async () => {
  stubFetch(new TypeError('Failed to fetch'));
  const error = await caught(setDone('a', true));
  expect(error.status).toBe(0);
  expect(error.code).toBe('network');
  expect(error.message).toBe(MESSAGES.network);
});

test('deleteTodo sends DELETE and accepts the empty 204', async () => {
  const fetchStub = stubFetch(new Response(null, { status: 204 }));
  await expect(deleteTodo('a/b')).resolves.toBeUndefined();
  expect(fetchStub).toHaveBeenCalledWith('/api/todos/a%2Fb', { method: 'DELETE' });
});

test('deleteTodo throws the body error and message on a failure', async () => {
  stubFetch(json({ error: 'internal error', message: MESSAGES.internal }, 500));
  const error = await caught(deleteTodo('a'));
  expect(error.status).toBe(500);
  expect(error.code).toBe('internal error');
  expect(error.message).toBe(MESSAGES.internal);
});

test('deleteTodo with a network failure gives the network message', async () => {
  stubFetch(new TypeError('Failed to fetch'));
  const error = await caught(deleteTodo('a'));
  expect(error.status).toBe(0);
  expect(error.code).toBe('network');
  expect(error.message).toBe(MESSAGES.network);
});

test('a non-2xx response throws the body error and message', async () => {
  stubFetch(json({ error: 'full', message: MESSAGES.listFull }, 409));
  const error = await caught(addTodo({ text: 'x', tags: [] }));
  expect(error.status).toBe(409);
  expect(error.code).toBe('full');
  expect(error.message).toBe(MESSAGES.listFull);
});

test('a non-2xx body that is not an ApiError gives internal error', async () => {
  stubFetch(new Response('<html>Bad gateway</html>', { status: 502 }));
  const error = await caught(listTodos());
  expect(error.status).toBe(502);
  expect(error.code).toBe('internal error');
  expect(error.message).toBe(MESSAGES.internal);
});

test('a JSON body with an unknown error code gives internal error', async () => {
  stubFetch(json({ error: 'teapot', message: 'secret detail' }, 500));
  const error = await caught(listTodos());
  expect(error.code).toBe('internal error');
  expect(error.message).toBe(MESSAGES.internal);
});

test('a 2xx body of the wrong shape gives internal error', async () => {
  stubFetch(json({ nope: true }));
  const error = await caught(listTodos());
  expect(error.status).toBe(200);
  expect(error.code).toBe('internal error');
  expect(error.message).toBe(MESSAGES.internal);
});

test('a network failure gives status 0, code network and the network message', async () => {
  stubFetch(new TypeError('Failed to fetch'));
  const error = await caught(listTodos());
  expect(error.status).toBe(0);
  expect(error.code).toBe('network');
  expect(error.message).toBe(MESSAGES.network);
});
