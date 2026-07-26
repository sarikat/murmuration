import { defineConfig } from 'vitest/config';

// Vite + Vitest share one config. The sim core is pure and runs in the
// 'node' test environment with no browser/GPU needed.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
