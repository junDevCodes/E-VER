import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom', 'three', '@react-three/fiber', '@react-three/drei', '@pixiv/three-vrm'],
    alias: {
      '@': path.resolve(__dirname, '.'),
      '@general': path.resolve(__dirname, './tests/general'),
      '@ssafy-mhk/e-ver': path.resolve(__dirname, '../sdk/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/general/setup.ts'],
    testTimeout: 10000,
    include: [
      'lib/**/*.test.{ts,tsx}',
      'tests/unit/**/*.test.{ts,tsx}',
    ],
    passWithNoTests: true,
  },
})
