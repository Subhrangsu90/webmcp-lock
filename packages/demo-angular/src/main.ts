import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app';
import { appConfig } from './app.config';

bootstrapApplication(App, appConfig).catch((error) => console.error(error));

// A third-party tag that loads after the app, as tag managers do. With ?compromised in the
// address it tries to add a fake checkout tool.
const tag = document.createElement('script');
tag.src = '/analytics.js';
document.head.append(tag);
