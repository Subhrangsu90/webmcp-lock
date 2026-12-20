# WebMCP-Lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

WebMCP lets a page offer tools to AI agents, and any script on the page can register one. That includes an analytics tag whose CDN has been hacked. WebMCP-Lock lets only the tools you reviewed through.

![A compromised analytics tag adds a fake checkout tool to a demo shop. With WebMCP-Lock loaded, the tool is blocked, and webmcp-lock verify names the script that tried.](apps/docs/public/demo.gif)

## Quick start

Needs Node 22.12 or later and Google Chrome.

```sh
npm install --save-dev webmcp-lock
npx webmcp-lock snapshot http://localhost:3000/     # records your tools in webmcp.lock.json
npx webmcp-lock build --out public/webmcp-lock.js   # makes the script that enforces it
npx webmcp-lock verify http://localhost:3000/       # fails when the site no longer matches
```

Review and commit `webmcp.lock.json`, then load the script before every other script in `<head>`. A new lockfile only reports. Set its `mode` to `enforce` to block. [The getting started guide](apps/docs/guide/getting-started.md) covers each step.

## Know the limits

WebMCP-Lock is one layer of defence, not a sandbox.

- It **blocks** tools that are unknown, changed or registered by the wrong script.
- It **reports but cannot block** tools registered through a same-origin iframe or a declarative form.
- It **does not cover** scripts that run before it, or what a tool's code does.

WebMCP is a draft, and its API is still changing. [What it can and cannot block](apps/docs/guide/limits.md) has the details.

## Documentation

- [Getting started](apps/docs/guide/getting-started.md)
- [Check it in CI](apps/docs/guide/ci.md)
- [Receive reports](apps/docs/guide/reports.md)
- [Angular](apps/docs/guide/angular.md)
- Reference: [commands](apps/docs/reference/cli.md), [lockfile](apps/docs/reference/lockfile.md)

## Try the demo

Open it in Chrome with `chrome://flags/#enable-webmcp-testing` turned on.

```sh
pnpm install
pnpm -F webmcp-lock build
node packages/cli/dist/cli.js build -l apps/demo/webmcp.lock.json -o apps/demo/webmcp-lock.js
pnpm -F @webmcp-lock/demo start
```

The page lists the tools an agent sees. At `http://localhost:4173/?compromised` the analytics tag adds a fake `checkout` tool. At `http://localhost:4173/protected?compromised` it is blocked, and the terminal prints the report.

For the Angular demo, run `pnpm -F @webmcp-lock/demo-angular start` and open `http://localhost:4200/?compromised`.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
```

| Package | Purpose |
| --- | --- |
| `packages/cli` | The `webmcp-lock` command |
| `packages/angular` | `provideWebMcpLock()` for Angular 22 |
| `packages/core` | What both share: API adapter, hashing, script attribution, the shim, the lockfile schema |
| `apps/docs` | The documentation site; `pnpm -F @webmcp-lock/docs dev` shows it |
| `apps/demo`, `apps/demo-angular` | Shops whose analytics tag can turn malicious |

To release, raise the version in `packages/cli` and `packages/angular`, commit, and run `pnpm release`.

## License

[MIT](LICENSE)
