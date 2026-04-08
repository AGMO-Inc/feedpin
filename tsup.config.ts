import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    splitting: false,
    clean: true,
    external: ['react', 'react-dom', 'html-to-image'],
    banner: {
      js: "'use client';",
    },
  },
  {
    entry: ['src/server.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    splitting: false,
    external: ['react', 'react-dom'],
  },
]);
