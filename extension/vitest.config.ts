import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The queue is tested here; tests/build.test.ts checks the store build leaves it out.
  define: { APPLY_QUEUE: 'true' },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts'],
  },
})
