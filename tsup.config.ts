import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    splitting: false,
    clean: true,
    external: ['react', 'react-dom', 'html-to-image', 'fs', 'fs/promises', 'path', 'node:fs', 'node:path', './local', '../api/local'],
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
  {
    entry: { local: 'src/api/local.ts' },
    format: ['esm', 'cjs'],
    dts: false,
    splitting: false,
    external: ['fs', 'fs/promises', 'path', 'node:fs', 'node:path'],
  },
]);
