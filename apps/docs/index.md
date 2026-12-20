---
layout: home
hero:
  name: WebMCP-Lock
  text: Decide which tools AI agents see on your site
  tagline: A lockfile you review like code, and a small script that enforces it in the browser.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: What it cannot block
      link: /guide/limits
features:
  - title: Record
    details: webmcp-lock snapshot opens your site in Chrome and writes its tools to webmcp.lock.json.
  - title: Enforce
    details: webmcp-lock build makes a script that blocks or reports every tool that is not in the lockfile.
  - title: Verify
    details: webmcp-lock verify fails your CI build when a tool is new, changed or missing.
---

## Why

WebMCP lets a page offer tools to AI agents. Any script on the page can register one, including an analytics tag whose CDN has been hacked, and the agent cannot tell it from yours.

![A compromised analytics tag adds a fake checkout tool to a demo shop. With WebMCP-Lock loaded, the tool is blocked, and webmcp-lock verify names the script that tried.](/demo.gif)
