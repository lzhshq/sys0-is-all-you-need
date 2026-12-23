import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  root: resolve(import.meta.dirname, 'browser-check'),
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'browser-check/index.html'),
        parameterIdentification: resolve(import.meta.dirname, 'browser-check/parameter-identification.html'),
        identifiability: resolve(import.meta.dirname, 'browser-check/identifiability.html'),
      },
    },
  },
});
