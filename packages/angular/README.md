# @webmcp-lock/angular

Enforces a [`webmcp-lock`](https://www.npmjs.com/package/webmcp-lock) lockfile in Angular 22 apps, so that only the WebMCP tools you reviewed reach AI agents.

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
