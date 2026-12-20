# WebMCP-Lock

A lockfile and runtime guard for the WebMCP tools a page exposes to AI agents.

1. `webmcp-lock snapshot` records a site's tools in `webmcp.lock.json`, which you review and commit.
2. `webmcp-lock build` turns the lockfile into a script that blocks or reports every other tool in the browser.
3. `webmcp-lock verify` fails your CI build when the site no longer matches the lockfile.

**Status:** early development, not yet on npm.

| Package | Purpose |
| --- | --- |
| `packages/cli` | The `webmcp-lock` command |
| `packages/angular` | `provideWebMcpLock()` for Angular 22 |
| `packages/core` | What both share: API adapter, hashing, script attribution, the shim, the lockfile schema |
| `packages/demo`, `packages/demo-angular` | Shops whose analytics tag can turn malicious |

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

The page lists the tools an agent sees. Compare `http://localhost:4173/?compromised`, where the analytics tag adds a fake `checkout` tool, with `http://localhost:4173/protected?compromised`, where the shim blocks it. The terminal prints the report the shim sends.

With the demo running, the other commands work from a second terminal:

```sh
node packages/cli/dist/cli.js snapshot http://localhost:4173/ -o shop.lock.json
node packages/cli/dist/cli.js verify "http://localhost:4173/?compromised" -l shop.lock.json
```

`verify` fails and names the analytics script that added `checkout`.

## How the shim decides

Load the built script first in `<head>`, without `async` or `defer`. Each `registerTool` call is copied, hashed and compared with the lock before the browser sees it.

| Mode | A tool that does not match |
| --- | --- |
| `enforce` | Is not registered; the caller gets a `NotAllowedError` |
| `quarantine` | Is not registered, but the caller is told it was, so the site keeps working |
| `report-only` | Is registered |

Every mode reports it. The shim cannot block a tool that avoids the page's own `registerTool`, such as a declarative form tool or one registered through an iframe. It reports those as `unguarded-tool`, or as `redefined-mid-session` when they take the name of a tool that was allowed before.

Same-origin frames that register tools need the script too. A lock made for production also works on a local or staging copy.

## Reports

Every violation goes to the browser console. With a `reportUri` in the lockfile, it is also sent there as a JSON `POST`:

```json
{
  "type": "webmcp-lock-violation",
  "tool": "checkout",
  "reason": "unknown-tool",
  "script": "https://cdn.example/analytics.js",
  "page": "/cart",
  "mode": "enforce",
  "time": "2026-12-20T09:15:00.000Z"
}
```

- The same violation is reported once per page load, and a page sends at most 100 reports.
- `page` is only the path, so query strings never leave the browser.
- A Content-Security-Policy must allow the address in `connect-src`. An endpoint on another origin must also answer CORS preflight requests.
- Anyone can send requests to a public endpoint, so treat reports as untrusted input. [The demo server](packages/demo/server.js) has a minimal endpoint.

## CI

`verify` visits the pages and exits with code 1 when a tool is new, changed, missing, registered by another script, or not covered by the lock. It works on pages with or without the shim. In GitHub Actions, once the package is published:

```yaml
- run: npm start & # however your site starts
- run: curl --retry 20 --retry-delay 1 --retry-connrefused -sSfo /dev/null http://localhost:3000/
- run: npx webmcp-lock verify http://localhost:3000/ http://localhost:3000/cart
```

GitHub's Ubuntu runners include Chrome. [This repository's workflow](.github/workflows/ci.yml) does the same with the demo shop.

## Angular

```ts
import lock from '../webmcp.lock.json';

export const appConfig: ApplicationConfig = {
  providers: [
    provideWebMcpLock({ lock }), // optional: mode, reportUri
    provideExperimentalWebMcpTools([/* your tools */]),
  ],
};
```

This guards the app's own tools and scripts that load after the app. A script in `index.html` that runs earlier can get around it, so add the script from `webmcp-lock build` there when you load third-party tags. With both, the script does the work and the provider stays idle.

Angular registers every tool from one bundle whose name changes with each build. Edit `allowedScripts` in the lockfile once to a pattern such as `https://shop.example/main*.js`; later snapshots keep it.

`ng serve` puts Angular in a separate file by default, which the pattern does not cover. Set `"prebundle": false` in the `serve` options of `angular.json`, as [the Angular demo](packages/demo-angular/angular.json) does. To try that demo, run `pnpm -F @webmcp-lock/demo-angular start` and open `http://localhost:4200/?compromised`.

## How a lockfile is made

- Each hash is the SHA-256 of the field's JSON with sorted keys and no whitespace. A field the tool does not have is `null`.
- `allowedScripts` holds the URL each tool was registered from, without its query. `*` in a pattern matches anything except `/`, for build hashes such as `app-*.js`.
- Without `allowedScripts`, any script is accepted unless it is known to come from another origin. `snapshot` does this, with a warning, for tools registered by `eval`.
- A new lockfile starts in `report-only` mode. Running `snapshot` again keeps the mode, `reportUri` and any patterns that still apply.
- Only tools registered while a page loads are recorded. Tools that appear on other routes or after a click need their own URL.
- A tool whose description changes between registrations cannot be locked; `snapshot` stops with an error.

The design, including what the shim cannot block, is in [docs](docs/).
