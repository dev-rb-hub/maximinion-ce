# @maximinion/proxy-transport

Phase 4: The Proxy Transport — context selection, session, cache, and transport foundations for delivering manifest-derived context to editors and AI assistants. This package is the API layer; it is not a released editor integration. See the [edition boundary](https://github.com/dev-rb-hub/maximinion-ce#edition-boundary) for what Community Edition and the planned commercial editions build on it.

## Installation

```bash
npm install @maximinion/proxy-transport
```

## Quick Start

```typescript
import { ProxyTransport } from '@maximinion/proxy-transport';

const proxy = new ProxyTransport();
await proxy.initialize(manifest, nodeMap); // from @maximinion/manifest-generator's generate()

const context = await proxy.getContextForCurrentFile('session-1', 4000);
console.log(context.nodes.length, 'nodes returned');
```

`manifest` and `nodeMap` are produced by `@maximinion/manifest-generator`'s `generate()`.

## API

- `initialize(manifest, nodeMap)` — loads a manifest, starts the transport server and (optionally) streaming.
- `queryContext(sessionId, query)` — query context for LLM consumption.
- `getContextForCurrentFile(sessionId, tokenBudget?)` — context for the IDE's active file.
- `getContextForNode(sessionId, nodeId, tokenBudget?)` — context focused on a single manifest node.
- `getRelatedContext(sessionId, nodeId, depth?)` — related nodes (imports/dependents) up to a given depth.
- `startIDEIntegration(sessionId)` — wires up IDE adapter commands/messages.

See [docs/API/proxy-api.md](../../docs/API/proxy-api.md) for extended reference.

## Licensing & Compliance

*"MaxiMinion.AI Community Edition is an independent, zero-cost tool provided strictly under the MIT License. The provision of this free tier does not constitute an operation in trade or commerce under the Australian Consumer Law (ACL), and the standard statutory consumer guarantees do not apply to this zero-cost release."*

## License

MIT
