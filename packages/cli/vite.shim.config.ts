import { defineConfig } from 'vite';

// The runtime shim, as one script that `build` completes with a lockfile.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/shim.ts', formats: ['iife'], name: 'webmcpLock', fileName: () => 'shim.js' },
  },
});
