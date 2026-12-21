import {
  extractImportSpecifiers,
  findImportCycles,
  rankFiles,
  resolveImport,
  selectWithinBudget,
} from '../src/core/librarian';

describe('context pack: findImportCycles', () => {
  test('finds direct and indirect cycles, not plain chains', () => {
    const cycles = findImportCycles([
      { path: 'a.ts', imports: ['b.ts'] },
      { path: 'b.ts', imports: ['a.ts'] },
      { path: 'x.ts', imports: ['y.ts'] },
      { path: 'y.ts', imports: ['z.ts'] },
      { path: 'z.ts', imports: ['x.ts', 'a.ts'] },
      { path: 'chain1.ts', imports: ['chain2.ts'] },
      { path: 'chain2.ts', imports: ['missing.ts'] },
    ]);
    expect(cycles).toEqual([
      ['a.ts', 'b.ts'],
      ['x.ts', 'y.ts', 'z.ts'],
    ]);
  });

  test('handles very long import chains without overflowing the stack', () => {
    const count = 50_000;
    const files = Array.from({ length: count }, (_v, i) => ({ path: `f${i}.ts`, imports: [`f${(i + 1) % count}.ts`] }));
    expect(findImportCycles(files)[0]).toHaveLength(count);
  });
});

describe('context pack: import extraction and resolution', () => {
  test('finds static, re-export, side-effect, dynamic and require specifiers', () => {
    const content = [
      "import { a } from './a';",
      "import type {\n  B,\n} from \"./b\";",
      "export * from './c';",
      "import './d.css';",
      "const e = await import('./e');",
      "const f = require('./f');",
      "import fs from 'fs';",
    ].join('\n');
    expect(extractImportSpecifiers(content).sort()).toEqual(['./a', './b', './c', './d.css', './e', './f', 'fs']);
  });

  test('resolves extensions, index files and TypeScript ESM .js imports', () => {
    const known = new Set(['src/a.ts', 'src/util/index.ts', 'src/esm.ts', 'lib/x.js']);
    expect(resolveImport('src/main.ts', './a', known)).toBe('src/a.ts');
    expect(resolveImport('src/main.ts', './util', known)).toBe('src/util/index.ts');
    expect(resolveImport('src/main.ts', './esm.js', known)).toBe('src/esm.ts');
    expect(resolveImport('src/main.ts', '../lib/x.js', known)).toBe('lib/x.js');
  });

  test('ignores packages, paths outside the root and missing files', () => {
    const known = new Set(['src/a.ts']);
    expect(resolveImport('src/main.ts', 'react', known)).toBeUndefined();
    expect(resolveImport('src/main.ts', '../../outside', known)).toBeUndefined();
    expect(resolveImport('src/main.ts', './missing', known)).toBeUndefined();
  });
});

describe('context pack: rankFiles', () => {
  test('ranks widely imported files first and explains why', () => {
    const ranked = rankFiles([
      { path: 'src/a.ts', content: "import { u } from './util';" },
      { path: 'src/b.ts', content: "import { u } from './util';\nimport { a } from './a';" },
      { path: 'src/util.ts', content: 'export const u = 1;' },
      { path: 'README.md', content: '# readme' },
    ]);

    expect(ranked.map((f) => f.path)).toEqual(['src/util.ts', 'src/a.ts', 'README.md', 'src/b.ts']);
    expect(ranked[0]).toMatchObject({ rank: 1, score: 1, importedBy: ['src/a.ts', 'src/b.ts'] });
    expect(ranked[0].reason).toBe('Imported by 2 files (a.ts, b.ts)');
    expect(ranked.find((f) => f.path === 'src/b.ts')!.reason).toBe(
      'Entry point: imports 2 local files, not imported by any',
    );
    expect(ranked.find((f) => f.path === 'README.md')!.reason).toBe('No local imports or importers');
  });

  test('handles import cycles and estimates tokens when not given', () => {
    const ranked = rankFiles([
      { path: 'a.ts', content: "import './b';" },
      { path: 'b.ts', content: "import './a';", tokens: 42 },
    ]);
    expect(ranked.map((f) => f.score)).toEqual([1, 1]);
    expect(ranked.find((f) => f.path === 'a.ts')!.tokens).toBe(4);
    expect(ranked.find((f) => f.path === 'b.ts')!.tokens).toBe(42);
  });

  test('returns an empty list for no files', () => {
    expect(rankFiles([])).toEqual([]);
  });

  test('imports do not cross roots', () => {
    const ranked = rankFiles(
      [
        { path: 'app/index.ts', content: "import '../shared/util';\nimport './util';" },
        { path: 'app/util.ts', content: '' },
        { path: 'shared/util.ts', content: '' },
      ],
      { roots: ['app', 'shared'] },
    );
    expect(ranked.find((f) => f.path === 'app/index.ts')!.imports).toEqual(['app/util.ts']);
    expect(ranked.find((f) => f.path === 'shared/util.ts')!.importedBy).toEqual([]);
  });
});

describe('context pack: selectWithinBudget', () => {
  const items = [
    { id: 'big', tokens: 60, score: 1 },
    { id: 'mid1', tokens: 50, score: 0.7 },
    { id: 'mid2', tokens: 50, score: 0.7 },
    { id: 'tiny', tokens: 5, score: 0.05 },
  ];

  test('finds the optimal set where taking the top item first would not', () => {
    const result = selectWithinBudget(items, 100);
    expect(result.method).toBe('exact');
    expect(result.selected.map((i) => i.id)).toEqual(['mid1', 'mid2']);
    expect(result.totalTokens).toBe(100);
    expect(result.totalScore).toBeCloseTo(1.4);
  });

  test('falls back to greedy for large inputs and stays within budget', () => {
    const result = selectWithinBudget(items, 100, { maxExactCells: 10 });
    expect(result.method).toBe('greedy');
    expect(result.totalTokens).toBeLessThanOrEqual(100);
    expect(result.selected.length).toBeGreaterThan(0);
  });

  test('greedy keeps a single large valuable item over many low-value small ones', () => {
    const result = selectWithinBudget(
      [
        { id: 'small', tokens: 1, score: 0.1 },
        { id: 'large', tokens: 100, score: 1 },
      ],
      100,
      { maxExactCells: 1 },
    );
    expect(result.selected.map((i) => i.id)).toEqual(['large']);
  });

  test('skips items larger than the budget and handles a zero budget', () => {
    expect(selectWithinBudget([{ tokens: 10, score: 1 }], 5).selected).toEqual([]);
    expect(selectWithinBudget(items, 0).selected).toEqual([]);
  });
});
