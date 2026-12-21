import * as Sentry from '@sentry/react';
import { ApiRequestError } from './api.ts';
import config from '../../../sentry.config.json';

/** Starts Sentry once sentry.config.json has a DSN (it isn't secret, so it's committed). */
export function initSentry(): void {
  if (!config.dsn) return;
  Sentry.init({ dsn: config.dsn, release: __RELEASE__, environment: __ENVIRONMENT__ });
}

export type TodoFeature = 'todos.list' | 'todos.add' | 'todos.tick' | 'todos.delete';

/** A 4xx is the server answering as designed (invalid input, list full, not found). */
function isExpected(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status >= 400 && error.status < 500;
}

/** Sends an unexpected failure to Sentry, tagged with the feature it came from. */
export function reportError(error: unknown, feature: TodoFeature): void {
  if (isExpected(error)) return;
  Sentry.captureException(error, { tags: { feature } });
}
