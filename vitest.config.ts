import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/src/**/*.test.{ts,tsx}'],
    passWithNoTests: true,
    // Coverage is switched on only by the root `test` script (`vitest run --coverage`), never
    // here: `pnpm factory:check` runs a partial `vitest run --changed`, which would count
    // untested files as 0%.
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        'apps/*/src/index.ts',
        'apps/*/src/main.tsx',
        '**/sentry.ts',
        '**/*.d.ts',
      ],
      reporter: ['text-summary', 'text'],
      thresholds: { lines: 80 },
    },
  },
});
