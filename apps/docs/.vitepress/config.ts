import { defineConfig } from 'vitepress';

// Set by GitHub Actions as "owner/name", so a local copy of the site has no GitHub link.
const repository = process.env.GITHUB_REPOSITORY;

export default defineConfig({
  title: 'WebMCP-Lock',
  description: 'A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents',
  cleanUrls: true,
  themeConfig: {
    search: { provider: 'local' },
    outline: 'deep',
    nav: [
      { text: 'Guide', link: '/guide/why' },
      { text: 'Reference', link: '/reference/cli' },
    ],
    socialLinks: repository ? [{ icon: 'github', link: `https://github.com/${repository}` }] : [],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Why you need it', link: '/guide/why' },
          { text: 'How it works', link: '/guide/how-it-works' },
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'What it can and cannot block', link: '/guide/limits' },
          { text: 'Check it in CI', link: '/guide/ci' },
          { text: 'Receive reports', link: '/guide/reports' },
          { text: 'Angular', link: '/guide/angular' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Commands', link: '/reference/cli' },
          { text: 'Lockfile', link: '/reference/lockfile' },
        ],
      },
    ],
  },
});
