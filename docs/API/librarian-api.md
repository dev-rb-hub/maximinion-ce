# Phase 2: The Librarian - API Reference

Complete API documentation for the Librarian package.

## Installation

```bash
npm install @maximinion/librarian
```

## Quick Start

```typescript
import { Librarian, LibrarianOptions, GraphResult } from '@maximinion/librarian';

const librarian = new Librarian({
  pageRankDampingFactor: 0.85,
  pageRankIterations: 40,
});

const graph = await librarian.analyze('./src');
console.log(graph.centrality);
console.log(graph.importantModules);
```

## Core Classes

### `Librarian`

Analyzes codebase structure and importance.

**Constructor:**
```typescript
constructor(options: LibrarianOptions)
```

**Methods:**
- `analyze(input: string): Promise<GraphResult>`
- `getCentrality(fileId: string): CentralityScore`
- `findCriticalPath(): string[]`
- `detectClusters(): Cluster[]`

### `LibrarianOptions`

Configuration options.

```typescript
interface LibrarianOptions {
  pageRankDampingFactor?: number;     // 0.85 (standard)
  pageRankIterations?: number;         // 40 (recommended)
  betweennessWeight?: number;          // 0.3
  closenessWeight?: number;            // 0.15
  maxDependencyDepth?: number;        // 10
  timeoutMs?: number;                  // 30000
}
```

### `GraphResult`

Result from graph analysis.

```typescript
interface GraphResult {
  nodes: FileNode[];
  edges: DependencyEdge[];
  centrality: CentralityScores;
  importantModules: ImportantModule[];
  clusters: Cluster[];
  statistics: GraphStatistics;
}

interface CentralityScores {
  pageRank: Map<string, number>;
  betweenness: Map<string, number>;
  closeness: Map<string, number>;
  composite: Map<string, number>;
}
```

## Methods

### `analyze(input: string | string[]): Promise<GraphResult>`

Analyze directory or file dependency graph.

**Example:**
```typescript
const graph = await librarian.analyze('./src');
const topFiles = Array.from(graph.centrality.composite.entries())
  .sort((a, b) => b[1] - a[1])
  .slice(0, 10)
  .map(([file]) => file);
```

### `getCentrality(fileId: string): CentralityScore`

Get importance scores for a specific file.

**Returns:**
```typescript
interface CentralityScore {
  pageRank: number;
  betweenness: number;
  closeness: number;
  composite: number;     // Weighted average
}
```

### `findCriticalPath(): string[]`

Find the longest dependency chain.

**Example:**
```typescript
const path = librarian.findCriticalPath();
console.log('Critical files:', path);
// Output: ['main.ts', 'services.ts', 'db.ts', 'config.ts']
```

### `detectClusters(): Cluster[]`

Find groups of tightly-coupled modules.

**Example:**
```typescript
const clusters = librarian.detectClusters();
clusters.forEach(cluster => {
  console.log(`Cluster: ${cluster.name}`);
  console.log(`  Files: ${cluster.files.join(', ')}`);
  console.log(`  Cohesion: ${cluster.cohesion}`);
});
```

### `rankFiles(files, options?): RankedFile[]`

Ranks in-memory files (`{ path, content, tokens? }`, paths with `/` separators) by PageRank over their local import graph. Relative `import`, `export … from`, `import()`, and `require()` specifiers are resolved against the given paths (TypeScript/JavaScript extensions, `index` files, and `./x.js` → `./x.ts`); package imports are ignored. Reads no files.

```typescript
interface RankedFile {
  path: string;
  rank: number;        // 1 = most important
  score: number;       // normalized PageRank, top file = 1
  tokens: number;      // given, or estimated at ~4 characters per token
  imports: string[];
  importedBy: string[];
  reason: string;      // e.g. "Imported by 3 files (a.ts, b.ts, c.ts)"
}
```

### `selectWithinBudget(items, budget, options?): BudgetSelection`

0/1 knapsack over `{ tokens, score }` items: returns the subset with the highest total score that fits the budget. Exact (dynamic programming) when items × budget ≤ `options.maxExactCells` (default 20,000,000); otherwise greedy by score per token, falling back to the single best item when that scores higher. `method` reports which was used.

```typescript
const ranked = rankFiles(files);
const { selected, totalTokens, method } = selectWithinBudget(ranked, 8000);
```

### `findImportCycles(files): string[][]`

Groups of files that import each other, directly or through other files (strongly connected components of the import graph with more than one file; iterative Tarjan, so deep chains cannot overflow the stack). Takes `rankFiles()` output or any `{ path, imports }` list.

```typescript
const cycles = findImportCycles(rankFiles(files));
// [['src/a.ts', 'src/b.ts']]
```

## CLI Usage

The Librarian has no CLI; use the programmatic API:

```typescript
import { Librarian } from '@maximinion/librarian';
import * as fs from 'fs';

const librarian = new Librarian();
const analysis = await librarian.analyze('./src');

// Export to JSON
fs.writeFileSync('graph.json', JSON.stringify(analysis.graph, null, 2));

// Critical paths, clusters, and statistics
console.log(analysis.criticalPaths);
console.log(analysis.clusters);
console.log(librarian.getSummary(analysis));
```

## Examples

See [../EXAMPLES/librarian-example.ts](../EXAMPLES/librarian-example.ts) for complete examples.

---

**Full Documentation:** See [../PHASE_2.md](../PHASE_2.md)
