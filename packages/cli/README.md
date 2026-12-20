# webmcp-lock

**Decide which tools AI agents see on your site, and keep everyone else's out.**

![A compromised analytics tag adds a fake checkout tool to a demo shop. With WebMCP-Lock loaded, the tool is blocked, and webmcp-lock verify names the script that tried.](https://raw.githubusercontent.com/Subhrangsu90/webmcp-lock/main/apps/docs/public/demo.gif)

**The problem.** With WebMCP, a new and still experimental browser feature, your page can offer tools to AI agents. But any script on the page can add a tool too, and the agent can't tell who added it. If your analytics script gets hacked, it can add a fake `checkout` tool, and the agent will trust it because it is on your site.

**The fix.** This works like `package-lock.json`, but for the tools on your page. You write down the tools you approve. A small script in the browser blocks or reports all others, and a command for your CI tells you when something changed.

## Quick start

```sh
npm install --save-dev webmcp-lock
npx webmcp-lock snapshot http://localhost:3000/     # records your tools in webmcp.lock.json
npx webmcp-lock build --out public/webmcp-lock.js   # makes the script that enforces it
npx webmcp-lock verify http://localhost:3000/       # fails when the site no longer matches
```

1. Review `webmcp.lock.json` and commit it.
2. Load the built script before every other script in `<head>`, without `async` or `defer`.
3. A new lockfile only reports, in the browser console. When nothing unexpected shows up, set its `mode` to `enforce` and build again.

Needs Node 22.12 or later and Google Chrome. Run `npx webmcp-lock --help` for all options.

## What it can't do

This is one layer of defence, not a sandbox. Tools registered through a same-origin iframe or a declarative form are reported but cannot be blocked. Scripts that run before the built script are not covered, and neither is what a tool's code does.

Read the [full documentation](https://subhrangsu90.github.io/webmcp-lock/). For Angular apps, see [`@webmcp-lock/angular`](https://www.npmjs.com/package/@webmcp-lock/angular).
