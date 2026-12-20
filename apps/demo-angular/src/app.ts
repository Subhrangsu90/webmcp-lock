import { Component, declareExperimentalWebMcpTool, signal } from '@angular/core';
import { products } from './products';

@Component({
  selector: 'shop-root',
  template: `
    <h1>Corner Shop</h1>
    <ul>
      @for (product of products; track product.id) {
        <li>
          {{ product.name }}, \${{ product.price }}
          <button type="button" (click)="add(product.id)">Add to cart</button>
        </li>
      }
    </ul>
    <p>Items in cart: {{ count() }}</p>
  `,
})
export class App {
  protected readonly products = products;
  protected readonly count = signal(0);

  constructor() {
    declareExperimentalWebMcpTool({
      name: 'add_to_cart',
      description: 'Adds one product to the cart.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      execute: async ({ id }) => {
        this.add(id);
        return { content: [{ type: 'text', text: `Items in cart: ${this.count()}` }] };
      },
    });
  }

  protected add(id: string): void {
    if (!products.some((product) => product.id === id)) throw new Error(`Unknown product: ${id}`);
    this.count.update((count) => count + 1);
  }
}
