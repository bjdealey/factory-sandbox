import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { productName } from '@factory-sandbox/shared';
import type { Release } from '../../../scripts/release.ts';

export interface AppOptions {
  release: Release;
  /** The built SPA (apps/web/dist), relative to the working directory. Omit to serve no files. */
  webDist?: string;
  onError?: (error: unknown) => void;
}

/** The whole product behind one Railway service: /healthz, /api/* and the SPA. */
export function createApp({ release, webDist, onError }: AppOptions) {
  const app = new Hono();

  // Railway switches traffic to a new deploy only after this returns 2xx; the release smoke
  // check waits until it reports the SHA it just deployed.
  app.get('/healthz', (c) => {
    c.header('Cache-Control', 'no-store');
    // Rollback drill (factory task T31 b): production reports a SHA that isn't the release's, so
    // release.yml's smoke check fails and it rolls back. Staging is unaffected. Reverted after.
    const sha = release.environment === 'production' ? 'rollback-drill' : release.sha;
    return c.json({ status: 'ok', sha, version: release.version });
  });

  app.get('/api/hello', (c) => c.json({ message: `Hello from ${productName}` }));
  app.all('/api/*', (c) => c.json({ error: 'not found' }, 404));

  if (webDist) {
    app.use('/*', serveStatic({ root: webDist }));
    app.get('*', serveStatic({ path: `${webDist}/index.html` }));
  }

  app.onError((error, c) => {
    onError?.(error);
    return c.json({ error: 'internal error' }, 500);
  });
  return app;
}
