import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    globals: false,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'web/tests/**/*.test.tsx'],
    testTimeout: 15000,
  },
});
