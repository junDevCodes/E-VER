import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@general': path.resolve(__dirname, './tests/general'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/general/setup.ts'],
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      all: true,
      include: [
        'src/lib/pose/coordinateTransform.ts',
        'src/lib/physics/clothSimulation.ts',
        'src/lib/measurement/scaleCalculator.ts',
        'src/lib/measurement/sizeRecommender.ts',
        'src/lib/garment/garmentInstance.ts',
        'src/lib/pose/smoothing.ts',
      ],
    },
  },
});
