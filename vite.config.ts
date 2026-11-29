import { defineConfig } from 'vitest/config';

// Relative base so the same build works from GitHub Pages, a USB stick or `npm run booth`.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { main: 'index.html', board: 'board.html' },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
