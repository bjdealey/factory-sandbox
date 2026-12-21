import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The staging Sentry release is created by CI, not by the app, so the workflow file is the thing
// under test: these checks stop a later edit from quietly dropping a part of it.
const workflow = readFileSync(
  new URL('../../../.github/workflows/sentry-staging.yml', import.meta.url),
  'utf8',
);

describe('sentry-staging workflow', () => {
  it('runs for pushes to develop, and only develop', () => {
    expect(workflow).toMatch(/^on:\n {2}push:\n {4}branches: \[develop\]\n/m);
    expect(workflow).not.toMatch(/branches:.*main/);
  });

  it('runs in the staging environment, not production', () => {
    expect(workflow).toMatch(/environment:\s*\n\s+name: staging/);
    expect(workflow).not.toMatch(/name: production/);
  });

  it('keeps the token in the environment: never printed, never an argument', () => {
    expect(workflow).toContain('SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}');
    for (const line of workflow.split('\n')) {
      if (/\b(echo|printf|cat)\b/.test(line)) expect(line).not.toMatch(/SENTRY_AUTH_TOKEN/);
      if (/sentry-cli/.test(line)) expect(line).not.toMatch(/--auth-token/);
    }
  });

  it('creates the release for the SHA when it does not exist yet', () => {
    expect(workflow).toMatch(
      /sentry-cli release view "\$SHA"[^\n]*\|\| pnpm exec sentry-cli release create "\$SHA"/,
    );
  });

  it('builds the same bundle Railway builds, so source map debug IDs match', () => {
    expect(workflow).toContain('RAILWAY_GIT_COMMIT_SHA: ${{ github.sha }}');
    expect(workflow).toContain('RAILWAY_ENVIRONMENT_NAME: staging');
    expect(workflow).toMatch(/run: pnpm build\n/);
  });

  it('uploads the source maps to that release and finalizes it', () => {
    expect(workflow).toContain('sentry-cli sourcemap upload dist --release "$SHA"');
    expect(workflow).toContain('sentry-cli release finalize "$SHA"');
    expect(workflow).toContain('sentry-cli release deploy "$SHA" staging');
  });

  it('fails loudly when Sentry settings are missing', () => {
    expect(workflow).toContain('::error::');
    for (const name of ['SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT']) {
      expect(workflow).toContain(name);
    }
  });
});
