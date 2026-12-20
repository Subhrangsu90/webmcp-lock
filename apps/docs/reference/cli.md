# Commands

## snapshot

```sh
webmcp-lock snapshot <url...> [options]
```

Opens each page in Chrome and writes the tools it registers to a lockfile. An existing lockfile is updated: its mode, report address and script patterns that still apply are kept.

Only tools registered while a page loads are recorded. A tool that appears on another route or after a click needs an address that shows it directly. All pages must be on one origin.

| Option | Default | |
| --- | --- | --- |
| `-o`, `--out <file>` | `webmcp.lock.json` | Lockfile to write or update |
| `--origin <url>` | The origin of the pages | Origin to lock, when the pages are served from a staging copy |
| `--settle <ms>` | `1000` | Quiet time that ends the recording of a page |
| `--timeout <ms>` | `30000` | Limit for loading a page, and for it to settle |

## verify

```sh
webmcp-lock verify <url...> [options]
```

Compares the pages with a lockfile and changes nothing. [More about using it in CI](../guide/ci).

| Option | Default | |
| --- | --- | --- |
| `-l`, `--lock <file>` | `webmcp.lock.json` | Lockfile to compare with |
| `--settle <ms>` | `1000` | As for `snapshot` |
| `--timeout <ms>` | `30000` | As for `snapshot` |

## build

```sh
webmcp-lock build [options]
```

Writes one script that contains the lockfile and enforces it. Run it again after every change to the lockfile.

| Option | Default | |
| --- | --- | --- |
| `-l`, `--lock <file>` | `webmcp.lock.json` | Lockfile to read |
| `-o`, `--out <file>` | `webmcp-lock.js` | Script to write |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success; for `verify`, everything matches |
| `1` | Something went wrong; for `verify`, also when there are differences |
| `2` | The command was not used correctly |
