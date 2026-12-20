# WebMCP-Lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

**Status:** early development. The API adapter and lockfile schema exist; the CLI, runtime shim and Angular provider do not yet.

| Package | Purpose | State |
| --- | --- | --- |
| `packages/core` | API adapter, lockfile schema; later hashing, matching and reporting | In progress |
| `packages/cli` | `webmcp-lock snapshot` and `verify` | Placeholder |
| `packages/angular` | `provideWebMcpLock()` | Placeholder |
| `packages/demo` | Shop page with a malicious tag | Placeholder |

## Development

Needs Node 22.12 or later, pnpm and an installed Google Chrome with WebMCP support. The tests turn the WebMCP feature on themselves.

```sh
pnpm install
pnpm typecheck
pnpm test
```

The design, including what the shim cannot block, is in [docs](docs/).
