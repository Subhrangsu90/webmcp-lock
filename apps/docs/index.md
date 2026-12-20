---
layout: home
hero:
  name: WebMCP-Lock
  text: Decide which tools AI agents see on your site
  tagline: Any script on your page can hand tools to an AI agent. Make sure only yours get through.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Why you need it
      link: /guide/why
features:
  - title: 1. Record
    details: Open your site once and write its tools to a lockfile. You review it and commit it, like any other code.
  - title: 2. Guard
    details: Load one small script first on your page. It checks every tool against your lockfile and blocks or reports the rest.
  - title: 3. Verify
    details: Run one command in CI. It fails when your tools change, and names the script responsible.
---

## The problem

With WebMCP, your page can offer tools to AI agents, such as `search_products` or `add_to_cart`. But any other script on the page can offer tools too: your analytics, your chat widget, the tag that marketing added last week. **The agent can't tell which ones are yours.**

If one of those scripts is hacked, it can add a fake `checkout` tool. The agent trusts it, because it is on your site.

![A compromised analytics tag adds a fake checkout tool to a demo shop. With WebMCP-Lock loaded, the tool is blocked, and webmcp-lock verify names the script that tried.](/demo.gif)

## The fix

WebMCP-Lock works like `package-lock.json`, but for the tools on your page. You write down the tools you approve, and a small guard script keeps everything else away from the agent. When something doesn't match, you get a report that names the script.

There is no server and no account, and at first it only reports, so you can try it without breaking anything.

- [Why you need it](/guide/why): the full story, and why the protections you already have miss this
- [How it works](/guide/how-it-works): what happens behind the scenes, in plain words
- [What it can and cannot block](/guide/limits): the honest limits
