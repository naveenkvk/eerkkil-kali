import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  test: {
    // Let the size-regression test read style.css via ?raw.
    css: true,
  },
});
