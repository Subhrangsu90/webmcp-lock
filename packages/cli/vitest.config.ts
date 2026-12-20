import { defineConfig } from 'vitest/config';

// Each test drives a real Chrome through the built command.
export default defineConfig({ test: { testTimeout: 60_000 } });
