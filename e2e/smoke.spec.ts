import { expect, test } from '@playwright/test';

// @smoke specs run after every release against the live URL (scripts/smoke-web.mjs), so keep
// them fast and free of side effects: they run against production. These only read.
test('home page loads @smoke', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Tagged Todos');
  await expect(page.getByRole('heading', { level: 1, name: 'Tagged Todos' })).toBeVisible();
});

test('the footer shows the version /healthz reports @smoke', async ({ page, request }) => {
  const health = await request.get('/healthz');
  expect(health.ok()).toBe(true);
  const { version } = (await health.json()) as { version: string };

  await page.goto('/');
  await expect(page.getByRole('contentinfo')).toHaveText(`v${version}`);
});
