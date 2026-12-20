# Getting started

You need Node 22.12 or later and Google Chrome. Chrome must be recent enough to include WebMCP; the commands turn the feature on themselves.

## 1. Record your tools

Start your site, then list every page that registers tools:

```sh
npm install --save-dev webmcp-lock
npx webmcp-lock snapshot http://localhost:3000/ http://localhost:3000/cart --origin https://shop.example
```

`--origin` is your production address. Leave it out when you record the live site.

Open `webmcp.lock.json` and check two things for each tool: that you expect it, and that `allowedScripts` names a script you trust. If your script names contain a build hash, replace the hash with `*`, as in `https://shop.example/app-*.js`. Then commit the file.

## 2. Add the script to your pages

```sh
npx webmcp-lock build --out public/webmcp-lock.js
```

Load it before every other script, without `async` or `defer`:

```html
<head>
  <script src="/webmcp-lock.js"></script>
  <!-- everything else -->
</head>
```

The lockfile is built into the script, so run `build` again whenever the lockfile changes. Making it part of your site's build is the simplest way.

## 3. Watch, then block

A new lockfile starts in `report-only` mode: nothing is blocked, and each mismatch is written to the browser console. Add a [`reportUri`](./reports) to collect them from real visitors.

When no unexpected reports arrive, set `"mode": "enforce"` in the lockfile and build again.

| Mode | A tool that does not match the lockfile |
| --- | --- |
| `report-only` | Is registered |
| `quarantine` | Is not registered, but the script is told it was, so the site keeps working |
| `enforce` | Is not registered, and the script gets a `NotAllowedError` |

All three modes report it.

## 4. Keep it up to date

When you change a tool on purpose, run `snapshot` again and review the difference in the lockfile. It keeps your mode, report address and any script patterns that still apply. To catch changes you did not intend, [run `verify` in CI](./ci).
