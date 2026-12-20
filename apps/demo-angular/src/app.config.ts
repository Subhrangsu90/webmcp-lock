import { type ApplicationConfig, provideExperimentalWebMcpTools } from '@angular/core';
import { provideWebMcpLock } from '@webmcp-lock/angular';
import lock from '../webmcp.lock.json';
import { products } from './products';

export const appConfig: ApplicationConfig = {
  providers: [
    provideWebMcpLock({ lock }),
    provideExperimentalWebMcpTools([
      {
        name: 'search_products',
        description: 'Lists the products whose name contains the query.',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
        execute: async ({ query }) => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                products.filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())),
              ),
            },
          ],
        }),
      },
    ]),
  ],
};
