# Security policy

WebMCP-Lock exists to keep unwanted tools away from AI agents, so a way around it matters. Thank you for taking the time to report one.

## Reporting a problem

**Please don't open a public issue.** Instead, [report it privately on GitHub](https://github.com/Subhrangsu90/webmcp-lock/security/advisories/new). Only the maintainers can see your report until a fix is ready.

It helps to include:

- what an attacker could do
- the smallest page or script that shows it
- the version of WebMCP-Lock and of your browser
- the `mode` in your lockfile, and whether you use the built script, the Angular provider or both

## What counts

Please report privately if you can:

- get a tool past `enforce` or `quarantine` mode when it is not in the lockfile, was changed, or comes from a script that is not allowed
- register a tool without it being reported at all
- make WebMCP-Lock name the wrong script
- change or switch off the guard from a script that runs after it
- make `snapshot`, `verify` or `build` run code on the computer that uses them, or write files other than the one they were told to

## Known limits

Some things can't be blocked, and the documentation says so: tools added through a same-origin iframe or a declarative form, scripts that run before the guard, and what a tool's code does. [What it can and cannot block](https://subhrangsu90.github.io/webmcp-lock/guide/limits) has the full list. An ordinary issue is fine for questions and ideas about these.

If one of them should be *reported* by the guard but isn't, that is a security problem. Please report it privately.

## Supported versions

Fixes go into the latest version on npm. Please check that the problem still happens there.
