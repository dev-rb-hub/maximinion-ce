/**
 * Phase 2: The Librarian - File-level context pack
 * Ranks workspace files by their import graph and selects the best set within a token budget.
 * Works on in-memory text only, so callers decide how (and whether) files are read.
 */

import * as path from 'path';

export interface SourceFile {
  /** Workspace-relative path with `/` separators, for example `src/index.ts`. */
  path: string;
  content: string;
  /** Token weight of the file. Estimated from the content (~4 characters per token) when omitted. */
  tokens?: number;
}

export interface RankedFile {
  path: string;
  /** 1-based position, most important first. */
  rank: number;
  /** PageRank over the import graph, normalized so the top file scores 1. */
  score: number;
  tokens: number;
  /** Local files this file imports. */
  imports: string[];
  /** Local files that import this file. */
  importedBy: string[];
  /** Why the file ranks where it does. */
  reason: string;
}

export interface RankFilesOptions {
  /** PageRank damping factor. */
  damping?: number;
  maxIterations?: number;
  /** Stop once the total score change in one iteration falls below this. */
  tolerance?: number;
  /**
   * Path prefixes of independent roots (for example workspace folders). Imports only link files
   * under the same root, so `../` cannot reach into another root.
   */
  roots?: string[];
}

export interface BudgetItem {
  tokens: number;
  score: number;
}

export interface BudgetSelection<T extends BudgetItem> {
  /** Chosen items, in input order. */
  selected: T[];
  totalTokens: number;
  totalScore: number;
  /** `exact`: optimal 0/1 knapsack. `greedy`: fast approximation for large inputs. */
  method: 'exact' | 'greedy';
}

export interface SelectWithinBudgetOptions {
  /** Largest items × budget table solved exactly; larger inputs use the greedy selector. */
  maxExactCells?: number;
}

const CHARS_PER_TOKEN = 4;
const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.d.ts'];
// TypeScript ESM code imports `./util.js` while the source file is `./util.ts`.
const COMPILED_TO_SOURCE: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

const SPECIFIER_PATTERNS = [
  /\bfrom\s*['"]([^'"\r\n]+)['"]/g,
  /\bimport\s*['"]([^'"\r\n]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"\r\n]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"]([^'"\r\n]+)['"]\s*\)/g,
];

/**
 * Module specifiers referenced by `import`, `export … from`, dynamic `import()` and `require()`.
 * Regex-based, so a specifier inside a comment or string can also match; unresolved ones are
 * ignored by {@link rankFiles}.
 */
export function extractImportSpecifiers(content: string): string[] {
  const found = new Set<string>();
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of content.matchAll(pattern)) found.add(match[1]);
  }
  return [...found];
}

/**
 * Resolves a relative specifier from `fromPath` to one of the known files, trying the usual
 * TypeScript/JavaScript extensions and `index` files. Package imports return undefined.
 */
export function resolveImport(fromPath: string, specifier: string, known: ReadonlySet<string>): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), specifier));
  if (base.startsWith('../') || base === '..') return undefined;

  const candidates = [base];
  const extension = path.posix.extname(base);
  for (const sourceExtension of COMPILED_TO_SOURCE[extension] ?? []) {
    candidates.push(base.slice(0, -extension.length) + sourceExtension);
  }
  for (const ext of RESOLVE_EXTENSIONS) candidates.push(base + ext);
  for (const ext of RESOLVE_EXTENSIONS) candidates.push(`${base}/index${ext}`);

  return candidates.find((candidate) => candidate !== fromPath && known.has(candidate));
}

function listNames(paths: string[], limit = 3): string {
  const names = paths.slice(0, limit).map((p) => path.posix.basename(p));
  return paths.length > limit ? `${names.join(', ')} and ${paths.length - limit} more` : names.join(', ');
}

function describe(file: Pick<RankedFile, 'imports' | 'importedBy'>): string {
  const { imports, importedBy } = file;
  if (importedBy.length > 0) {
    const plural = importedBy.length === 1 ? 'file' : 'files';
    return `Imported by ${importedBy.length} ${plural} (${listNames(importedBy)})`;
  }
  if (imports.length > 0) {
    const plural = imports.length === 1 ? 'file' : 'files';
    return `Entry point: imports ${imports.length} local ${plural}, not imported by any`;
  }
  return 'No local imports or importers';
}

/**
 * Ranks files by PageRank over their local import graph: a file imported by many (or by important)
 * files ranks high. Ties keep a stable order by path.
 */
export function rankFiles(files: SourceFile[], options: RankFilesOptions = {}): RankedFile[] {
  const damping = options.damping ?? 0.85;
  const maxIterations = options.maxIterations ?? 100;
  const tolerance = options.tolerance ?? 1e-9;

  const unique = new Map<string, SourceFile>();
  for (const file of files) unique.set(file.path, file);
  const paths = [...unique.keys()].sort();
  const count = paths.length;
  if (count === 0) return [];

  const index = new Map(paths.map((p, i) => [p, i]));
  const known = new Set(paths);
  const roots = [...(options.roots ?? [])].sort((a, b) => b.length - a.length);
  const rootOf = (p: string) => roots.find((root) => p.startsWith(`${root}/`));
  const imports: string[][] = paths.map(() => []);
  const importedBy: string[][] = paths.map(() => []);

  paths.forEach((from, i) => {
    const targets = new Set<string>();
    for (const specifier of extractImportSpecifiers(unique.get(from)!.content)) {
      const target = resolveImport(from, specifier, known);
      if (target && rootOf(target) === rootOf(from)) targets.add(target);
    }
    for (const target of [...targets].sort()) {
      imports[i].push(target);
      importedBy[index.get(target)!].push(from);
    }
  });

  // Importers pass their score on to the files they import; files that import nothing share theirs evenly.
  let scores = new Array<number>(count).fill(1 / count);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const dangling = paths.reduce((sum, _p, i) => (imports[i].length === 0 ? sum + scores[i] : sum), 0);
    const base = (1 - damping) / count + (damping * dangling) / count;
    const next = new Array<number>(count).fill(base);
    for (let i = 0; i < count; i++) {
      if (imports[i].length === 0) continue;
      const share = (damping * scores[i]) / imports[i].length;
      for (const target of imports[i]) next[index.get(target)!] += share;
    }
    const delta = next.reduce((sum, value, i) => sum + Math.abs(value - scores[i]), 0);
    scores = next;
    if (delta < tolerance) break;
  }

  const max = Math.max(...scores);
  const ranked = paths.map((p, i) => {
    const file = unique.get(p)!;
    return {
      path: p,
      rank: 0,
      score: max > 0 ? scores[i] / max : 0,
      tokens: file.tokens ?? Math.ceil(file.content.length / CHARS_PER_TOKEN),
      imports: imports[i],
      importedBy: importedBy[i],
      reason: describe({ imports: imports[i], importedBy: importedBy[i] }),
    };
  });

  // Scores within floating-point noise of each other count as ties.
  ranked.sort((a, b) => (Math.abs(b.score - a.score) > 1e-12 ? b.score - a.score : a.path.localeCompare(b.path)));
  ranked.forEach((file, i) => (file.rank = i + 1));
  return ranked;
}

function greedySelect<T extends BudgetItem>(items: T[], budget: number): number[] {
  const fits = items.map((item, i) => ({ item, i })).filter(({ item }) => item.tokens <= budget);
  const byDensity = [...fits].sort((a, b) => {
    const da = a.item.tokens === 0 ? Infinity : a.item.score / a.item.tokens;
    const db = b.item.tokens === 0 ? Infinity : b.item.score / b.item.tokens;
    return db - da || b.item.score - a.item.score;
  });
  const chosen: number[] = [];
  let used = 0;
  let value = 0;
  for (const { item, i } of byDensity) {
    if (used + item.tokens <= budget) {
      chosen.push(i);
      used += item.tokens;
      value += item.score;
    }
  }
  // Density-greedy can miss one large, valuable item; taking the better of the two is a 2-approximation.
  const best = fits.reduce<{ item: T; i: number } | undefined>(
    (top, entry) => (!top || entry.item.score > top.item.score ? entry : top),
    undefined,
  );
  return best && best.item.score > value ? [best.i] : chosen;
}

function exactSelect<T extends BudgetItem>(items: T[], budget: number): number[] {
  const width = budget + 1;
  const best = new Float64Array(width);
  const keep = new Uint8Array(items.length * width);
  items.forEach((item, i) => {
    const weight = item.tokens;
    for (let capacity = budget; capacity >= weight; capacity--) {
      const withItem = best[capacity - weight] + item.score;
      if (withItem > best[capacity] + 1e-12) {
        best[capacity] = withItem;
        keep[i * width + capacity] = 1;
      }
    }
  });
  const chosen: number[] = [];
  let capacity = budget;
  for (let i = items.length - 1; i >= 0; i--) {
    if (keep[i * width + capacity]) {
      chosen.push(i);
      capacity -= items[i].tokens;
    }
  }
  return chosen;
}

/**
 * Picks the items with the highest total score whose tokens fit the budget (0/1 knapsack).
 * Solved exactly with dynamic programming when items × budget is small enough, otherwise greedily.
 */
export function selectWithinBudget<T extends BudgetItem>(
  items: T[],
  budget: number,
  options: SelectWithinBudgetOptions = {},
): BudgetSelection<T> {
  const capacity = Math.max(0, Math.floor(budget));
  const maxExactCells = options.maxExactCells ?? 20_000_000;
  const normalized = items.map((item) => ({ ...item, tokens: Math.max(0, Math.ceil(item.tokens)) }));
  const exact = normalized.length * (capacity + 1) <= maxExactCells;

  const chosen = new Set(exact ? exactSelect(normalized, capacity) : greedySelect(normalized, capacity));
  const selected = items.filter((_item, i) => chosen.has(i));
  return {
    selected,
    totalTokens: [...chosen].reduce((sum, i) => sum + normalized[i].tokens, 0),
    totalScore: selected.reduce((sum, item) => sum + item.score, 0),
    method: exact ? 'exact' : 'greedy',
  };
}

/**
 * Import cycles: groups of files that import each other directly or through other files
 * (strongly connected components with more than one file, Tarjan's algorithm). Each group is
 * sorted by path, and groups are sorted by their first path.
 */
export function findImportCycles(files: Array<Pick<RankedFile, 'path' | 'imports'>>): string[][] {
  const paths = files.map((file) => file.path);
  const index = new Map(paths.map((p, i) => [p, i]));
  const edges = files.map((file) => file.imports.flatMap((target) => (index.has(target) ? [index.get(target)!] : [])));

  const order = new Array<number>(paths.length).fill(-1);
  const low = new Array<number>(paths.length).fill(0);
  const onStack = new Array<boolean>(paths.length).fill(false);
  const stack: number[] = [];
  const cycles: string[][] = [];
  let counter = 0;

  // Iterative, so deep import chains cannot overflow the call stack.
  for (let root = 0; root < paths.length; root++) {
    if (order[root] !== -1) continue;
    const work: Array<{ node: number; next: number }> = [{ node: root, next: 0 }];
    order[root] = low[root] = counter++;
    stack.push(root);
    onStack[root] = true;
    while (work.length > 0) {
      const frame = work[work.length - 1];
      const { node } = frame;
      if (frame.next < edges[node].length) {
        const target = edges[node][frame.next++];
        if (order[target] === -1) {
          order[target] = low[target] = counter++;
          stack.push(target);
          onStack[target] = true;
          work.push({ node: target, next: 0 });
        } else if (onStack[target]) {
          low[node] = Math.min(low[node], order[target]);
        }
        continue;
      }
      work.pop();
      if (work.length > 0) low[work[work.length - 1].node] = Math.min(low[work[work.length - 1].node], low[node]);
      if (low[node] === order[node]) {
        const group: string[] = [];
        let member: number;
        do {
          member = stack.pop()!;
          onStack[member] = false;
          group.push(paths[member]);
        } while (member !== node);
        if (group.length > 1) cycles.push(group.sort());
      }
    }
  }
  return cycles.sort((a, b) => a[0].localeCompare(b[0]));
}
