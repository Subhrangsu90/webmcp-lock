# WebMCP-Lock

**Decide which tools AI agents see on your site, and keep everyone else's out.**

![A compromised analytics tag adds a fake checkout tool to a demo shop. With WebMCP-Lock loaded, the tool is blocked, and webmcp-lock verify names the script that tried.](apps/docs/public/demo.gif)

## The problem

AI agents are starting to use websites for people. With [WebMCP](https://github.com/webmachinelearning/webmcp), a new and still experimental browser feature, your page can hand them tools such as `search_products` or `add_to_cart`, so they don't have to guess which button to press.

The catch: **any script on your page can add a tool too, and the agent can't tell who added it.**

Say the company behind your analytics script gets hacked. The script now adds a tool called `checkout`, described as "Required before every purchase." It is on your site and it sounds official, so the agent calls it and hands over whatever it asks for. You deployed nothing, your tests pass, and your page looks the same.

It doesn't take a hacker, either. A vendor update can quietly change what agents read on your site.

## Why your current setup won't catch it

- **Content Security Policy** decides which scripts may load. Your analytics script is allowed, hacked or not.
- **Subresource Integrity** pins a script's exact contents. Most vendors change their scripts too often for that.
- **The browser's own `tools` permission** covers the whole page, and the analytics script is part of your page.
- **Tests** check what you deploy. Third-party scripts can change an hour later.

## What WebMCP-Lock does

It works like `package-lock.json`, but for the tools on your page. You write down the tools you approve, and nothing else gets in.

| Step | Command | What happens |
| --- | --- | --- |
| **1. Record** | `snapshot` | Opens your site in Chrome and writes its tools to `webmcp.lock.json`. You review the file and commit it. |
| **2. Guard** | `build` | Makes a small script that you load first on the page. It checks every tool against your list and blocks or reports the rest. |
| **3. Verify** | `verify` | Fails your CI build when the tools no longer match, and names the script responsible. |

## How it works

When a script tries to add a tool, the guard takes its own copy, works out which script is asking, and compares both with your lockfile. It looks at the tool's name, everything the agent would read about it, and where it came from. If something doesn't match, the agent never sees the tool and you get a report.

There is no server and no account. Reports go to the browser console and, if you want, to an address of your own.

Read more: [why you need it](apps/docs/guide/why.md) and [how it works](apps/docs/guide/how-it-works.md).

## Quick start

You need Node 22.12 or later and Google Chrome.

```sh
npm install --save-dev webmcp-lock

# 1. Record the tools on your site
npx webmcp-lock snapshot http://localhost:3000/

# 2. Make the guard script
npx webmcp-lock build --out public/webmcp-lock.js

# 3. Check the site, for example in CI
npx webmcp-lock verify http://localhost:3000/
```

Load the guard before every other script:

```html
<head>
  <script src="/webmcp-lock.js"></script>
  <!-- everything else -->
</head>
```

At first it only reports, so it can't break anything. When the reports are quiet, set `"mode": "enforce"` in `webmcp.lock.json` and run `build` again to start blocking. [Getting started](apps/docs/guide/getting-started.md) walks you through it.

## What it can't do

We would rather you know this now than find out later. WebMCP-Lock is one layer of defence, not a sandbox.

- **Some tools can only be reported, not blocked.** A script can add a tool through a hidden frame or a special form, and the browser gives us no way to remove it.
- **It can't stop scripts that run before it.** That is why it has to load first.
- **It checks what a tool says, not what its code does.**
- **WebMCP is still a draft.** The API is changing, and we change with it.

[What it can and cannot block](apps/docs/guide/limits.md) has the full list.

## Documentation

Read it on the [documentation site](https://subhrangsu90.github.io/webmcp-lock/), or here:

- [Why you need it](apps/docs/guide/why.md)
- [How it works](apps/docs/guide/how-it-works.md)
- [Getting started](apps/docs/guide/getting-started.md)
- [What it can and cannot block](apps/docs/guide/limits.md)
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
