# Receive reports

Every violation is written to the browser console. To collect them from visitors, add an address to the lockfile and build the script again:

```json
"reportUri": "/api/webmcp-violations"
```

Each violation is sent there as a JSON `POST`:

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

`script` is `null` when the script could not be identified, which is always the case for tools that were not registered through the page's `registerTool`.

## Reasons

| Reason | Meaning |
| --- | --- |
| `unknown-tool` | The lockfile has no tool with this name |
| `title-changed`, `description-changed`, `schema-changed`, `annotations-changed` | The tool differs from the lockfile |
| `exposure-changed` | The tool is offered to other origins than the lockfile says |
| `script-not-allowed` | The tool matches, but another script registered it |
| `unguarded-tool` | The tool [could not be blocked](./limits#reported-but-not-blocked) |
| `redefined-mid-session` | As above, and it took the name of a tool that was allowed before |

## Running an endpoint

- **Do not trust the content.** Anyone can send requests to a public address. Limit the size and rate, and escape the values wherever you show them.
- **Allow the address.** A Content-Security-Policy must list it in `connect-src`. An endpoint on another origin must also answer CORS preflight requests.
- **Expect gaps.** A page sends each violation once, and at most 100 in total. A hostile script on the page may still find ways to stop reports, so no reports does not prove that nothing happened.

`page` holds only the path, so query strings are never sent. [The demo server](https://github.com/Subhrangsu90/webmcp-lock/blob/main/apps/demo/server.js) has a minimal endpoint.
