import { defineConfig } from 'vite';

// GitHub Pages serves this repo at /dsisland/
export default defineConfig({
  base: '/dsisland/',
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { host: true },
});
