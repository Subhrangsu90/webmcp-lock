# Lockfile

```json
{
  "version": 1,
  "origin": "https://shop.example",
  "mode": "enforce",
  "reportUri": "/api/webmcp-violations",
  "tools": [
    {
      "name": "add_to_cart",
      "titleSha256": null,
      "descriptionSha256": "ad61a6a0767c714ba5d95a0b965b3b56fdea7bfc6f43e4b983e20407fcdbfa2c",
      "inputSchemaSha256": "3797626bd17e346de1adbbe242cd2c4e41a5956ccf7424c65cf45e2bbef10c81",
      "outputSchemaSha256": null,
      "annotationsSha256": null,
      "exposedTo": [],
      "allowedScripts": ["https://shop.example/app-*.js"]
    }
  ]
}
```

| Field | |
| --- | --- |
| `version` | Always `1` |
| `origin` | The site the lockfile is for. Script addresses on this origin also match a local or staging copy of the site |
| `mode` | `report-only`, `quarantine` or `enforce`. [What each does](../guide/getting-started#_3-watch-then-block) |
| `reportUri` | Optional. Where the browser sends [reports](../guide/reports) |
| `tools` | The tools that are allowed |

## Tools

**Hashes.** Each is the SHA-256 of the field's JSON, with sorted keys and no whitespace. `null` means the tool does not have that field. They hold no readable text, so review the tool's source along with the lockfile.

**`exposedTo`.** The other origins the tool is offered to.

**`allowedScripts`.** The scripts that may register the tool, without query strings. `*` matches anything except `/`.

When `allowedScripts` is missing, any script is accepted unless it is known to come from another origin. `snapshot` leaves it out, with a warning, for tools registered by `eval`.

A lockfile holds one definition per name. If a tool's description differs between pages or visits, it cannot be locked, and `snapshot` stops with an error.
