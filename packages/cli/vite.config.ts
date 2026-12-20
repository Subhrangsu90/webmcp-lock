import { defineConfig } from 'vite';

export default defineConfig({
  build: { ssr: 'src/cli.ts', target: 'node22', outDir: 'dist' },
});
