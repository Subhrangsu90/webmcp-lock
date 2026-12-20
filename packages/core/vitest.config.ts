import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', environment: 'node', include: ['test/{lockfile,hash}.test.ts'] } },
      {
        test: {
          name: 'chrome',
          include: ['test/**/*.test.ts'],
          exclude: ['test/lockfile.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright({
              launchOptions: { channel: 'chrome', args: ['--enable-features=WebMCP'] },
            }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
