import { defineConfig } from 'vite';

// The runtime shim, as one script that `build` completes with a lockfile.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/shim.ts', formats: ['iife'], name: 'webmcpLock', fileName: () => 'shim.js' },
    // Without strict mode, page scripts can reach these functions and their arguments through a stack
    // trace. It is not the default for scripts.
    rolldownOptions: { output: { strict: true } },
  },
});
