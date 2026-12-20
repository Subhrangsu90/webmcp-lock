# webmcp-lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

WebMCP lets any script on a page register tools for AI agents, including an analytics tag whose CDN has been hacked. This command records the tools you expect, makes a script that blocks or reports all others in the browser, and checks your site in CI.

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

**Limits:** this is one layer of defence, not a sandbox. Tools registered through a same-origin iframe or a declarative form are reported but cannot be blocked. Scripts that run before the built script are not covered, and neither is what a tool's code does.

For Angular apps, see `@webmcp-lock/angular`.
