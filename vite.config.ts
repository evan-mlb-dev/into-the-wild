import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 2000 }, // Phaser alone is ~1.4 MB
  test: {
    include: ['src/**/*.spec.ts'],
  },
});
