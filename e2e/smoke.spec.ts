import { expect, test } from '@playwright/test';

// @smoke specs run after every release against the live URL (scripts/smoke-web.mjs), so keep
// them fast and free of side effects: they run against production. This one only reads.
test('home page loads @smoke', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Tagged Todos');
  await expect(page.getByRole('heading', { level: 1, name: 'Tagged Todos' })).toBeVisible();
});
