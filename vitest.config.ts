import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'defcon-red-harness',
    environment: 'node',
    include: ['tests/harness/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
    isolate: true,
    passWithNoTests: false,
  },
});
