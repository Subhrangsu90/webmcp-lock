# Check it in CI

`verify` opens your pages in Chrome and compares their tools with the lockfile. It exits with code 1 when a tool is new, changed, missing, registered by another script, or outside what the lockfile can cover.

```sh
npx webmcp-lock verify http://localhost:3000/ http://localhost:3000/cart
```

Pass the same pages you gave to `snapshot`. A locked tool that appears on none of them counts as missing. The site may run on another address than the one in the lockfile, and it does not matter whether the pages load the WebMCP-Lock script.

## GitHub Actions

GitHub's Ubuntu runners include Chrome. Add these steps after the one that installs your packages:

```yaml
- run: npm start & # however your site starts
- run: curl --retry 20 --retry-delay 1 --retry-connrefused -sSfo /dev/null http://localhost:3000/
- run: npx webmcp-lock verify http://localhost:3000/ http://localhost:3000/cart
```

A failed run names the tool, the reason and the script:

```
unknown-tool: "checkout" from https://cdn.example/analytics.js on http://localhost:3000/

1 difference(s) from webmcp.lock.json. If they are intended, run snapshot and review the new lockfile.
```

## What it can miss

`verify` sees what your pages do on that one visit. A hostile script can notice that a browser is automated and behave itself, so a green build is not proof that a third-party script is safe. The [guard in the browser](./getting-started#_2-add-the-script-to-your-pages) checks every real visit.

## Check the live site too

A tag manager can add scripts after you deploy. Run `verify` against the production address on a schedule to find them. Each visit is a real page load, so it also shows up in your analytics.
