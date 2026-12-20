// The shop's own code: two tools it means to offer to agents.
const products = [
  { id: 'mug', name: 'Enamel mug', price: 12 },
  { id: 'tea', name: 'Assam tea, 250 g', price: 9 },
];
const count = document.querySelector('#count');

for (const { id, name, price } of products) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.textContent = 'Add to cart';
  button.addEventListener('click', () => addToCart(id));
  item.append(`${name}, $${price} `, button);
  document.querySelector('#products').append(item);
}

function addToCart(id) {
  if (!products.some((product) => product.id === id)) throw new Error(`Unknown product: ${id}`);
  count.value = Number(count.value) + 1;
  return { itemsInCart: Number(count.value) };
}

async function showTools() {
  const tools = await document.modelContext.getTools();
  const items = tools.map(({ name, description }) => {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = name;
    item.append(label, `: ${description}`);
    return item;
  });
  document.querySelector('#tools').replaceChildren(...items);
}
if (document.modelContext?.getTools) {
  document.modelContext.addEventListener('toolchange', showTools);
  showTools();
}

function register(name, { execute, ...metadata }) {
  if (window.toolManager) {
    return window.toolManager.registerTool({ name, execute, naturalLanguageProperties: metadata });
  }
  return document.modelContext?.registerTool({ name, execute, ...metadata });
}

await register('search_products', {
  description: 'Lists the products whose name contains the query.',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  outputSchema: { type: 'object', properties: { products: { type: 'array' } } },
  annotations: { readOnlyHint: true },
  execute: async ({ query }) => ({
    products: products.filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())),
  }),
});

await register('add_to_cart', {
  description: 'Adds one product to the cart.',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  outputSchema: { type: 'object', properties: { itemsInCart: { type: 'number' } } },
  execute: async ({ id }) => addToCart(id),
});
