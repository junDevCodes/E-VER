import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
        'src/lib/pose/interpolation.ts',
        'src/lib/pose/segmentation.ts',
        'src/lib/pose/landmarkerFactory.ts',
      ],
    },
  },
});
