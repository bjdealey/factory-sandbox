import * as Sentry from '@sentry/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ApiRequestError } from './api.ts';
import { reportError } from './sentry.ts';

vi.mock('@sentry/react', () => ({ init: vi.fn(), captureException: vi.fn() }));

beforeEach(() => {
  vi.mocked(Sentry.captureException).mockClear();
});

test('reports a server error with the feature tag', () => {
  const error = new ApiRequestError(500, 'internal error', 'oops');
  reportError(error, 'todos.add');
  expect(Sentry.captureException).toHaveBeenCalledWith(error, { tags: { feature: 'todos.add' } });
});

test('reports a network failure and a non-API error', () => {
  const network = new ApiRequestError(0, 'network', 'offline');
  const bug = new TypeError('x is undefined');
  reportError(network, 'todos.tick');
  reportError(bug, 'todos.delete');
  expect(Sentry.captureException).toHaveBeenCalledWith(network, {
    tags: { feature: 'todos.tick' },
  });
  expect(Sentry.captureException).toHaveBeenCalledWith(bug, {
    tags: { feature: 'todos.delete' },
  });
});

test.each([
  [400, 'invalid'],
  [404, 'not found'],
  [409, 'full'],
] as const)('skips an expected %i answer', (status, code) => {
  reportError(new ApiRequestError(status, code, 'expected'), 'todos.add');
  expect(Sentry.captureException).not.toHaveBeenCalled();
});
