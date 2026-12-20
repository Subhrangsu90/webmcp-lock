import { defineConfig } from 'vite';

// The part of `snapshot` that runs inside the page, as one self-contained script.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/capture.ts', formats: ['iife'], name: 'webmcpLockCapture', fileName: () => 'capture.js' },
    // Without strict mode, page scripts can reach these functions and their arguments through a stack
    // trace. It is not the default for scripts.
    rolldownOptions: { output: { strict: true } },
  },
});
