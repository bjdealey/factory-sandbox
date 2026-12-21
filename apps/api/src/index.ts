import { serve } from '@hono/node-server';
import { release } from '../../../scripts/release.ts';
import { createApp } from './app.ts';
import { initSentry, reportError } from './sentry.ts';
import { createTodoStore, loadStarterTodos } from './todos.ts';

// Railway starts this from the repo root: node apps/api/src/index.ts (Node strips the types).
const current = release();
initSentry(current);
const store = createTodoStore();
await loadStarterTodos(store, { onError: reportError });
const app = createApp({
  release: current,
  store,
  webDist: process.env.WEB_DIST ?? 'apps/web/dist',
  onError: reportError,
});
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => {
  console.log(`factory-sandbox ${current.version} (${current.sha}) listening on :${port}`);
});
