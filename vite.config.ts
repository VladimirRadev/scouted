import { defineConfig } from 'vitest/config';

// Relative base so the same build works from GitHub Pages, a USB stick or `npm run booth`.
export default defineConfig({
  base: './',
  // Polling: file events do not cross the WSL <-> Windows drive boundary (/mnt/c), so watch by polling.
  server: { watch: { usePolling: true, interval: 300 } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 40_000, // the four small fonts go into the CSS, so the offline cache needs no extra files
    rollupOptions: {
      input: { main: 'index.html', board: 'board.html' },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
