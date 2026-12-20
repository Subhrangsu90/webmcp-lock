# WebMCP-Lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

**Status:** early development. `snapshot` can record a site into a lockfile. Nothing enforces the lockfile yet: the runtime shim, `verify` and the Angular provider are still to come.

| Package | Purpose | State |
| --- | --- | --- |
| `packages/core` | API adapter, hashing, script attribution, lockfile schema | In progress |
| `packages/cli` | `webmcp-lock snapshot`; later `verify` | In progress |
| `packages/angular` | `provideWebMcpLock()` | Placeholder |
| `packages/demo` | Shop page whose analytics tag can turn malicious | Working |

## Development

Needs Node 22.12 or later, pnpm and an installed Google Chrome with WebMCP support. The tests turn the WebMCP feature on themselves.

```sh
pnpm install
pnpm typecheck
pnpm test
```

## Try the snapshot

```sh
pnpm -F webmcp-lock build
pnpm -F @webmcp-lock/demo start      # keep running; use a second terminal below
node packages/cli/dist/cli.js snapshot http://localhost:4173/ -o shop.lock.json
node packages/cli/dist/cli.js snapshot "http://localhost:4173/?compromised" -o hacked.lock.json
```

The second lockfile contains an extra `checkout` tool, with the analytics script that added it.

## How a lockfile is made

- Each hash is the SHA-256 of the field's JSON with sorted keys and no whitespace. A field the tool does not have is `null`.
- `allowedScripts` holds the URL each tool was registered from, without its query. `*` in a pattern matches anything except `/`, for build hashes such as `app-*.js`.
- Without `allowedScripts`, any script is accepted unless it is known to come from another origin. `snapshot` does this, with a warning, for tools registered by `eval`.
- A new lockfile starts in `report-only` mode. Running `snapshot` again keeps the mode, `reportUri` and any patterns that still apply.
- Only tools registered while a page loads are recorded. Tools that appear on other routes or after a click need their own URL.
- A tool whose description changes between registrations cannot be locked; `snapshot` stops with an error.

The design, including what the shim cannot block, is in [docs](docs/).
