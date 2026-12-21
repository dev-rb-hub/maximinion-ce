# @maximinion/librarian

Phase 2: The Librarian — dependency graph analysis and centrality scoring (PageRank, betweenness, closeness) for codebases.

## Installation

```bash
npm install @maximinion/librarian
```

## Quick Start

```typescript
import { Librarian } from '@maximinion/librarian';

const librarian = new Librarian({ pageRankIterations: 20 });
const analysis = await librarian.analyze('./src');

const topNodes = librarian.getTopNodes(analysis, 10);
console.log(topNodes.map((n) => n.id));
```

## API

- `analyze(sourcePath, filePattern = '**/*.ts')` — builds the dependency graph and ranks nodes by importance.
- `getTopNodes(analysis, limit)` — most important nodes by composite centrality score.
- `filterByImportance(analysis, threshold?)` — nodes above an importance threshold.
- `getNodesByType(analysis, type)` — nodes of a given type (`file`, `function`, `class`, `method`, `variable`, `module`).
- `selectContext(analysis, tokenBudget, includeTypes)` — select the most important code within a token budget for LLM context.

### File ranking and budget selection

Pure functions over in-memory text (no file system access), so callers decide how files are read:

- `rankFiles(files, options?)` — resolves relative `import`/`export … from`/`import()`/`require()` specifiers between the given files (TypeScript and JavaScript extensions, `index` files, and `./x.js` → `./x.ts`) and ranks files by PageRank over the import graph. Each result has `rank`, `score` (top file = 1), `tokens`, `imports`, `importedBy`, and a `reason` such as `Imported by 3 files (a.ts, b.ts, c.ts)`.
- `selectWithinBudget(items, budget, options?)` — picks the items with the highest total `score` whose `tokens` fit the budget: an exact 0/1 knapsack (dynamic programming) when items × budget is at most `maxExactCells` (default 20,000,000), otherwise a greedy approximation.
- `findImportCycles(files)` — groups of files that import each other, directly or indirectly (Tarjan's strongly connected components).
- `extractImportSpecifiers(content)` and `resolveImport(fromPath, specifier, knownPaths)` — the building blocks used by `rankFiles`.

```typescript
import { rankFiles, selectWithinBudget } from '@maximinion/librarian';

const ranked = rankFiles([
  { path: 'src/index.ts', content: "import { db } from './db';" },
  { path: 'src/db.ts', content: 'export const db = {};' },
]);
const pack = selectWithinBudget(ranked, 8000);
console.log(pack.selected.map((f) => `${f.path}: ${f.reason}`), pack.method);
```

See [docs/API/librarian-api.md](../../docs/API/librarian-api.md) for extended reference.

## Licensing & Compliance

*"MaxiMinion.AI Community Edition is an independent, zero-cost tool provided strictly under the MIT License. The provision of this free tier does not constitute an operation in trade or commerce under the Australian Consumer Law (ACL), and the standard statutory consumer guarantees do not apply to this zero-cost release."*

## License

MIT
