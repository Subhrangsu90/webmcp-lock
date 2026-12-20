# @webmcp-lock/angular

**Only the AI agent tools you approved, in your Angular 22 app.**

Angular 22 can offer your app's features to AI agents as WebMCP tools. But any other script on the page can add tools too, and the agent can't tell them from yours. This provider checks every tool against a lockfile you reviewed, and blocks or reports the rest. You make the lockfile with [`webmcp-lock`](https://www.npmjs.com/package/webmcp-lock).

```ts
import { type ApplicationConfig, provideExperimentalWebMcpTools } from '@angular/core';
import { provideWebMcpLock } from '@webmcp-lock/angular';
import lock from '../webmcp.lock.json';

export const appConfig: ApplicationConfig = {
  providers: [
    provideWebMcpLock({ lock }), // optional: mode, reportUri
    provideExperimentalWebMcpTools([/* your tools */]),
  ],
};
```

- Record `webmcp.lock.json` with `npx webmcp-lock snapshot` from your built app, and set `resolveJsonModule` to `true` in `tsconfig.json`.
- Angular's bundle name changes with each build, so change `allowedScripts` in the lockfile to a pattern such as `https://shop.example/main*.js`.
- For `ng serve`, add `"prebundle": false` to the `serve` options in `angular.json`. Otherwise the lock blocks your own tools.
- The provider cannot guard against scripts that run before your app. If `index.html` loads third-party tags, also load the script from `npx webmcp-lock build` first.

Read the [Angular guide](https://subhrangsu90.github.io/webmcp-lock/guide/angular) for the details.
