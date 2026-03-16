import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['lib/vision/**/*.test.ts'],
    passWithNoTests: true,
  },
})
