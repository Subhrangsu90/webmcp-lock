import { defineConfig } from 'vite';

// The part of `snapshot` that runs inside the page, as one self-contained script.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/capture.ts', formats: ['iife'], name: 'webmcpLockCapture', fileName: () => 'capture.js' },
  },
});
