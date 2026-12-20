import { it } from 'vitest';

// Attacks confirmed against the first design. They become real tests with the shim in week 3.
it.todo('blocks a direct registerTool call that is not in the lock');
it.todo('blocks a call through the registerTool prototype method');
it.todo('ignores edits made to a tool while it is being checked');
it.todo('reports a tool registered with a registerTool from a same-origin iframe');
it.todo('reports a declarative form tool');
