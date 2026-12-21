import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

// Not @smoke: this spec writes todos. The list is shared with real visitors on staging, so
// everything it makes carries a run-unique tag (also in the todo's text), and afterEach deletes
// by that tag, pass or fail. "e2e-" plus 8 random characters is a valid tag (a-z, 0-9, "-").
const runTag = `e2e-${randomUUID().replaceAll('-', '').slice(0, 8)}`;
const groceryTag = `${runTag}-a`;
const choreTag = `${runTag}-b`;
const groceryText = `Buy milk ${runTag}`;
const choreText = `Sweep floor ${runTag}`;

interface ApiTodo {
  id: string;
  tags: string[];
}

test.afterEach(async ({ request }) => {
  const listed = await request.get('/api/todos');
  expect(listed.ok()).toBe(true);
  const { todos } = (await listed.json()) as { todos: ApiTodo[] };
  for (const todo of todos.filter((candidate) => candidate.tags.includes(runTag))) {
    const deleted = await request.delete(`/api/todos/${todo.id}`);
    expect(deleted.status()).toBe(204);
  }

  const after = await request.get('/api/todos');
  const { todos: left } = (await after.json()) as { todos: ApiTodo[] };
  expect(left.filter((todo) => todo.tags.includes(runTag))).toEqual([]);
});

test('add, tick, filter and delete a todo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Tagged Todos' })).toBeVisible();

  async function add(text: string, tags: string[]) {
    await page.getByRole('textbox', { name: 'Todo', exact: true }).fill(text);
    await page
      .getByRole('textbox', { name: 'Tags (comma-separated)', exact: true })
      .fill(tags.join(', '));
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Todos' }).getByText(text)).toBeVisible();
  }

  const list = page.getByRole('list', { name: 'Todos' });
  const item = (text: string) => list.getByRole('listitem').filter({ hasText: text });

  // Add: two todos, each with the run tag and its own tag.
  await add(groceryText, [runTag, groceryTag]);
  await add(choreText, [runTag, choreTag]);
  await expect(item(groceryText)).toHaveCount(1);
  await expect(item(choreText)).toHaveCount(1);
  await expect(
    item(groceryText).getByRole('button', { name: groceryTag, exact: true }),
  ).toBeVisible();

  // Tick.
  const box = page.getByRole('checkbox', { name: `Mark ${groceryText} done` });
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();

  // Filter: only the todos with the chosen tag stay in the list.
  const filters = page.getByRole('group', { name: 'Filter by tag' });
  const groceryFilter = filters.getByRole('button', { name: groceryTag, exact: true });
  await groceryFilter.click();
  await expect(groceryFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(item(groceryText)).toHaveCount(1);
  await expect(item(choreText)).toHaveCount(0);
  await filters.getByRole('button', { name: 'All', exact: true }).click();
  await expect(item(choreText)).toHaveCount(1);

  // Delete.
  await page.getByRole('button', { name: `Delete ${choreText}` }).click();
  await expect(item(choreText)).toHaveCount(0);
  await expect(item(groceryText)).toHaveCount(1);
});
