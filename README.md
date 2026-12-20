# WebMCP-Lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

**Status:** early development. `snapshot` records a site into a lockfile and `build` turns it into a script that enforces it. Reports only go to the browser console so far; sending them to `reportUri`, the `verify` command and the Angular provider are still to come.

| Package | Purpose | State |
| --- | --- | --- |
| `packages/core` | API adapter, hashing, script attribution, the shim itself, lockfile schema | In progress |
| `packages/cli` | `webmcp-lock snapshot` and `build`; later `verify` | In progress |
| `packages/angular` | `provideWebMcpLock()` | Placeholder |
| `packages/demo` | Shop page whose analytics tag can turn malicious | Working |

## Development

Needs Node 22.12 or later, pnpm and an installed Google Chrome with WebMCP support. The tests turn the WebMCP feature on themselves.

```sh
pnpm install
pnpm typecheck
pnpm test
```

## Try it

Open the demo in Chrome with `chrome://flags/#enable-webmcp-testing` turned on.

```sh
pnpm -F webmcp-lock build
node packages/cli/dist/cli.js build -l packages/demo/webmcp.lock.json -o packages/demo/webmcp-lock.js
pnpm -F @webmcp-lock/demo start
```

The page lists the tools an agent sees. Compare `http://localhost:4173/?compromised`, where the analytics tag adds a fake `checkout` tool, with `http://localhost:4173/protected?compromised`, where the shim blocks it and the console names the script.

To record lockfiles yourself, keep the demo running and use a second terminal:

```sh
node packages/cli/dist/cli.js snapshot http://localhost:4173/ -o shop.lock.json
node packages/cli/dist/cli.js snapshot "http://localhost:4173/?compromised" -o hacked.lock.json
```

The second lockfile contains an extra `checkout` tool, with the analytics script that added it.

## How the shim decides

Load the built script first in `<head>`, without `async` or `defer`. Each `registerTool` call is copied, hashed and compared with the lock before the browser sees it.

| Mode | A tool that does not match |
| --- | --- |
| `enforce` | Is not registered; the caller gets a `NotAllowedError` |
| `quarantine` | Is not registered, but the caller is told it was, so the site keeps working |
| `report-only` | Is registered |

Every mode reports it. The shim cannot block a tool that avoids the page's own `registerTool`, such as a declarative form tool or one registered through an iframe. It reports those as `unguarded-tool`, or as `redefined-mid-session` when they take the name of a tool that was allowed before.

Same-origin frames that register tools need the script too. A lock made for production also works on a local or staging copy.

## How a lockfile is made

- Each hash is the SHA-256 of the field's JSON with sorted keys and no whitespace. A field the tool does not have is `null`.
- `allowedScripts` holds the URL each tool was registered from, without its query. `*` in a pattern matches anything except `/`, for build hashes such as `app-*.js`.
- Without `allowedScripts`, any script is accepted unless it is known to come from another origin. `snapshot` does this, with a warning, for tools registered by `eval`.
- A new lockfile starts in `report-only` mode. Running `snapshot` again keeps the mode, `reportUri` and any patterns that still apply.
- Only tools registered while a page loads are recorded. Tools that appear on other routes or after a click need their own URL.
- A tool whose description changes between registrations cannot be locked; `snapshot` stops with an error.

The design, including what the shim cannot block, is in [docs](docs/).
