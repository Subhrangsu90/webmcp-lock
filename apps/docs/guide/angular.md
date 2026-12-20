# Angular

`@webmcp-lock/angular` guards the tools an Angular 22 app registers through Angular's experimental WebMCP functions.

```sh
npm install @webmcp-lock/angular
npm install --save-dev webmcp-lock
```

[Record a lockfile](./getting-started#_1-record-your-tools) from your built app, set `resolveJsonModule` to `true` in `tsconfig.json`, and add the provider:

```ts
import { type ApplicationConfig, provideExperimentalWebMcpTools } from '@angular/core';
import { provideWebMcpLock } from '@webmcp-lock/angular';
import lock from '../webmcp.lock.json';

export const appConfig: ApplicationConfig = {
  providers: [
    provideWebMcpLock({ lock }),
    provideExperimentalWebMcpTools([/* your tools */]),
  ],
};
```

`mode` and `reportUri` are optional and replace the values in the lockfile. On a server the provider does nothing.

## Script names

Angular registers every tool from one bundle, and its name changes with each build. Change `allowedScripts` in the lockfile to a pattern once; later snapshots keep it:

```json
"allowedScripts": ["https://shop.example/main*.js"]
```

`ng serve` puts Angular in a separate file that this pattern does not match, so the lock would block your own tools. Add this to the `serve` options in `angular.json`:

```json
"prebundle": false
```

## Third-party tags

The provider starts with your app, so it cannot guard against scripts that run earlier. If `index.html` loads third-party tags, also [load the WebMCP-Lock script first](./getting-started#_2-add-the-script-to-your-pages). With both in place the script does the work and the provider stays idle.
