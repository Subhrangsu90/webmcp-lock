# What it can and cannot block

WebMCP-Lock is one layer of defence, not a sandbox. A script that runs on your page can still do everything else a script can do.

## Blocked

In `enforce` and `quarantine` mode, a call to the page's `registerTool` is blocked when:

- the tool is not in the lockfile
- its title, description, input schema, output schema, annotations or `exposedTo` origins changed
- the calling script is not listed in `allowedScripts`

The check works on a private copy, so a script cannot change the tool after it was checked. Calling the browser's method through its prototype, or patching built-ins such as `JSON.stringify` later, does not get around it.

## Reported, but not blocked

Some tools never pass through the page's `registerTool`, and browsers offer no way to remove them:

- a tool registered with the `registerTool` of a new same-origin iframe
- a declarative tool made from a form with a `toolname` attribute

They are reported as `unguarded-tool`, or as `redefined-mid-session` when they take the name of a tool that was allowed before.

## Not covered

- **Scripts that run before WebMCP-Lock.** They can keep the browser's own method. Load the script first.
- **What a tool does.** The lockfile covers what a tool says about itself, not its code. A trusted script that is itself compromised can register an identical tool that behaves differently.
- **Other frames.** A same-origin frame that registers tools needs the script too. A frame from another origin needs its own lockfile.
- **Inline scripts.** They share the address of the page, so the lockfile cannot tell one from another. `snapshot` warns about them.

## Browser support

WebMCP is a draft, and its API is still changing. WebMCP-Lock supports `document.modelContext`, which Chrome 159 has, the older `navigator.modelContext`, and `window.toolManager` from the current draft. No browser we could test has `window.toolManager` yet, so that path is tested only against a stand-in.

In a browser without WebMCP, the script does nothing.
