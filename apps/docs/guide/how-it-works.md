# How it works

Think of a guest list at a door. You write the list, a guard checks everyone against it, and now and then someone walks through the room to see whether anybody got in another way.

## 1. You write the list

`webmcp-lock snapshot` opens your site in a real Chrome, waits for the tools to appear, and writes them to `webmcp.lock.json`. For each tool it records:

- **its name**
- **a fingerprint of what the agent reads**: the title, description, inputs, outputs and hints
- **which script added it**
- **which other sites can use it**, if any

A fingerprint (a SHA-256 hash) is a short code made from the text. Change a single letter of the description and the code is completely different, so even a small edit stands out.

You check the file and commit it. From then on, a change to your tools shows up in code review like any other change.

## 2. The guard checks everyone at the door

`webmcp-lock build` turns your list into one small script, about 4 KB when compressed. You load it before everything else on the page.

Pages add tools by calling a browser function, `registerTool`. The guard puts itself in front of that function. Whenever a script tries to add a tool, the guard:

1. **Makes its own copy of the tool**, so the script can't pass the check and then swap the description.
2. **Finds out which script is asking.** It gets this from the browser, not from the script.
3. **Compares both with your list.**
4. **Lets the tool in, or doesn't.**

For the fake `checkout` from the [story](./why#a-short-story), the browser console shows:

```
[webmcp-lock] unknown-tool: "checkout" { script: "https://cdn.example/analytics.js", … }
```

You decide how strict the guard is. Start with `report-only`, which lets everything in but tells you about it. Move to `enforce` when you are sure your list is right. [Getting started](./getting-started#_3-watch-then-block) explains the modes.

## 3. The guard also checks the room

There are a few ways to add a tool without using that door, for example through a hidden frame. The browser gives the guard no way to remove those tools.

So each time the browser says the tools have changed, the guard goes through the full list that agents can see, and reports any tool that it didn't let in itself. It can't stop these, but you will hear about them.

## 4. CI checks your list

`webmcp-lock verify` opens your site again and compares it with the list. If someone edits a description and forgets the lockfile, the build fails and says which tool changed and which script added it.

Run it on your live site on a schedule too, and you will also catch the changes that other companies make after you deploy.

## Questions people ask

**Does it send my data anywhere?**
No. There is no WebMCP-Lock server. Reports go to the browser console and, if you set one up, to an address of your own.

**Will it slow my page down?**
Very little. On our test PC, checking a tool added about 0.14 milliseconds.

**What if it blocks one of my own tools by mistake?**
That is why new lockfiles only report. Watch the reports for a while, and turn on blocking when they are quiet.

**What if WebMCP itself changes?**
It probably will, because it is still a draft. WebMCP-Lock keeps everything that depends on the browser's API in one place, and already supports the older and newer versions of it.

**Can a hacked script just switch the guard off?**
Not by replacing browser functions after the guard has loaded. The guard keeps its own copies of everything it needs, and we test it against a script that tampers with them. A script that runs *before* the guard is another matter, so load the guard first. [The limits page](./limits) lists what gets past it.
