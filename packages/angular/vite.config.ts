import { defineConfig } from 'vite';

// One module with the core inside, so that apps need no other package.
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    rolldownOptions: { external: ['@angular/core'] },
  },
});
