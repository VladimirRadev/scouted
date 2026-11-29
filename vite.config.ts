import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Relative base so the same build works from GitHub Pages, a USB stick or `npm run booth`.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        board: resolve(import.meta.dirname, 'board.html'),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
