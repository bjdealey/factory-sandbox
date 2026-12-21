import {
  MESSAGES,
  type ApiError,
  type DonePatch,
  type NewTodo,
  type Todo,
} from '@factory-sandbox/shared';

const API_ERRORS: readonly string[] = [
  'invalid',
  'full',
  'not found',
  'too large',
  'internal error',
] satisfies ApiError['error'][];

/** Thrown for every failed call: `status` is 0 when the server couldn't be reached. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ApiError['error'] | 'network';

  constructor(status: number, code: ApiError['error'] | 'network', message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

function isApiError(body: unknown): body is ApiError {
  if (typeof body !== 'object' || body === null) return false;
  const { error, message } = body as Record<string, unknown>;
  return typeof error === 'string' && API_ERRORS.includes(error) && typeof message === 'string';
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Sends the request and returns the parsed body of a 2xx, or throws an ApiRequestError. */
async function request(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiRequestError(0, 'network', MESSAGES.network);
  }
  const body = await readJson(response);
  if (!response.ok) {
    if (isApiError(body)) throw new ApiRequestError(response.status, body.error, body.message);
    throw new ApiRequestError(response.status, 'internal error', MESSAGES.internal);
  }
  return body;
}

function malformed(status: number): ApiRequestError {
  return new ApiRequestError(status, 'internal error', MESSAGES.internal);
}

export async function listTodos(): Promise<Todo[]> {
  const body = await request('/api/todos');
  const todos = (body as { todos?: unknown } | undefined)?.todos;
  if (!Array.isArray(todos)) throw malformed(200);
  return todos as Todo[];
}

export async function addTodo(input: NewTodo): Promise<Todo> {
  const body = await request('/api/todos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const todo = (body as { todo?: unknown } | undefined)?.todo;
  if (typeof todo !== 'object' || todo === null) throw malformed(201);
  return todo as Todo;
}

export async function setDone(id: string, done: boolean): Promise<Todo> {
  const body = await request(`/api/todos/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ done } satisfies DonePatch),
  });
  const todo = (body as { todo?: unknown } | undefined)?.todo;
  if (typeof todo !== 'object' || todo === null) throw malformed(200);
  return todo as Todo;
}

/** A todo that is already gone is a success: the API answers 204 either way. */
export async function deleteTodo(id: string): Promise<void> {
  await request(`/api/todos/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
