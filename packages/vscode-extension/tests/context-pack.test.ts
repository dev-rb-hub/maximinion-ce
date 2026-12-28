import * as vm from 'vm';
import { effectiveBudget, focusPack } from '../src/chat/context';
import { buildGraphData, renderGraphHtml, scriptJson } from '../src/context-pack/graph';
import { createIgnoreMatcher } from '../src/context-pack/ignore';
import {
  describeBudget,
  describeBudgetSize,
  folderPrefixes,
  folderRelativePath,
  languageForPath,
  packTokens,
  planContextPack,
} from '../src/context-pack/plan';

describe('.maximinionignore matcher', () => {
  test.each([
    ['generated/', 'generated/client.ts', true],
    ['generated/', 'src/generated/client.ts', true],
    ['generated/', 'generated.ts', false],
    ['*.test.ts', 'src/deep/a.test.ts', true],
    ['*.test.ts', 'src/a.ts', false],
    ['/fixtures', 'fixtures/a.ts', true],
    ['/fixtures', 'src/fixtures/a.ts', false],
    ['src/**/mock?.ts', 'src/a/b/mock1.ts', true],
    ['src/**/mock?.ts', 'src/mock1.ts', true],
    ['src/**/mock?.ts', 'lib/a/mock1.ts', false],
    ['legacy', 'src/legacy/a.ts', true],
    ['# comment', 'comment', false],
    ['\\#hash.ts', '#hash.ts', true],
  ])('%s against %s → %s', (pattern, file, ignored) => {
    expect(createIgnoreMatcher(pattern)(file)).toBe(ignored);
  });

  test('the last matching line wins, so ! re-includes', () => {
    const ignored = createIgnoreMatcher('*.gen.ts\n!keep.gen.ts\r\n');
    expect(ignored('src/drop.gen.ts')).toBe(true);
    expect(ignored('src/keep.gen.ts')).toBe(false);
  });

  test('as in Git, files inside an ignored folder cannot be re-included', () => {
    const ignored = createIgnoreMatcher('private/\n!*.ts\n!private/keep.ts');
    expect(ignored('private/x.ts')).toBe(true);
    expect(ignored('private/keep.ts')).toBe(true);
    expect(ignored('private/deep/x.ts')).toBe(true);
    expect(ignored('public/x.ts')).toBe(false);
  });

  test('dir/** ignores what is inside the folder, so its direct files can be re-included', () => {
    const ignored = createIgnoreMatcher('generated/**\n!generated/index.ts');
    expect(ignored('generated/client.ts')).toBe(true);
    expect(ignored('generated/deep/client.ts')).toBe(true);
    expect(ignored('generated/index.ts')).toBe(false);
    expect(ignored('generated')).toBe(false);
  });

  test('hostile patterns stay fast, even across many distinct deep folders', () => {
    const huge = `${'*/'.repeat(250_000)}*`;
    const backtracking = `${'**/'.repeat(30)}${'*a?'.repeat(150)}b`;
    const many = Array.from({ length: 5000 }, (_v, i) => `**/a*${i}*a*/**/a*a*`).join('\n');
    const ignored = createIgnoreMatcher([huge, backtracking, many].join('\n'));
    const started = Date.now();
    for (let i = 0; i < 2000; i++) ignored(`${i}/${'a/'.repeat(30)}${'a'.repeat(200)}`);
    expect(Date.now() - started).toBeLessThan(3000);
    // Once the matching budget is spent, files count as ignored rather than being read.
    expect(ignored('src/plain.ts')).toBe(true);
  });
});

describe('planContextPack', () => {
  const files = [
    { path: 'src/main.ts', content: "import './util';", tokens: 30 },
    { path: 'src/util.ts', content: 'export {};', tokens: 20 },
    { path: 'src/huge.ts', content: 'export {};', tokens: 500 },
  ];

  test('includes the files that fit the budget and explains the rest', () => {
    const plan = planContextPack(files, 100);
    expect(plan.entries.map((entry) => [entry.path, entry.included])).toEqual([
      ['src/util.ts', true],
      ['src/huge.ts', false],
      ['src/main.ts', true],
    ]);
    expect(plan).toMatchObject({ totalTokens: 50, includedCount: 2, method: 'exact' });
    expect(plan.entries[1].selection).toContain('more than your whole budget');
  });

  test('selects nothing when the budget is off', () => {
    const plan = planContextPack(files, 0);
    expect(plan.method).toBe('none');
    expect(plan.entries.every((entry) => !entry.included)).toBe(true);
  });

  test('token estimates include the payload heading and fence', () => {
    expect(packTokens('src/a.ts', '')).toBeGreaterThan(0);
    expect(languageForPath('src/App.TSX')).toBe('typescriptreact');
    expect(languageForPath('Makefile')).toBe('');
  });

  test('multi-root folder prefixes are unique even when names repeat', () => {
    expect(folderPrefixes(['app', 'lib'])).toEqual(['app', 'lib']);
    const prefixes = folderPrefixes(['src', 'src', 'src (2)']);
    expect(new Set(prefixes).size).toBe(3);
    expect(prefixes[2]).toBe('src (2)');
  });

  test('folder-relative paths ignore drive letter case, as VS Code reports both on Windows', () => {
    expect(folderRelativePath('/C:/Users/me/ws', '/c:/Users/me/ws/src/api/orders.ts')).toBe('src/api/orders.ts');
    expect(folderRelativePath('/home/me/ws', '/home/me/ws/a.ts')).toBe('a.ts');
    expect(folderRelativePath('/home/me/ws', '/home/me/other/a.ts')).toBeUndefined();
    expect(folderRelativePath('/home/me/ws', '/home/me/ws')).toBeUndefined();
  });

  test('describes budget use in plain words', () => {
    expect(describeBudget(planContextPack(files, 100))).toBe(
      '✓ 2 files in the pack, using ~50 of your ~100-token budget (50%). 1 file left out to stay within budget.',
    );
    expect(describeBudget(planContextPack(files, 0))).toContain('Your token budget is off');
    expect(describeBudgetSize(8000)).toBe('about 31 KB or 800 lines of code');
  });

  test('a chat question moves files whose paths mention it into the pack first', () => {
    const plan = planContextPack(
      [...files, { path: 'src/auth/session.ts', content: 'export {};', tokens: 40 }],
      60,
    );

    const focused = focusPack(plan, 'How does the auth session expire?', 60);
    expect(focused.entries.find((entry) => entry.path === 'src/auth/session.ts')?.included).toBe(true);
    expect(focused.entries.find((entry) => entry.path === 'src/main.ts')?.included).toBe(false);
    expect(focused.totalTokens).toBeLessThanOrEqual(60);
    expect(effectiveBudget(8000, 100_000)).toBe(8000);
    expect(effectiveBudget(8000, 10)).toBe(500);
    expect(effectiveBudget(0, 1000)).toBe(0);
  });
});

describe('dependency graph', () => {
  const cyclic = [
    { path: 'src/a.ts', content: "import './b';", tokens: 10 },
    { path: 'src/b.ts', content: "import './a';\nimport './util';", tokens: 10 },
    { path: 'src/util.ts', content: '', tokens: 10 },
    { path: 'src/main.ts', content: "import './util';", tokens: 10 },
  ];

  test('marks import cycles in the plan, the nodes and the edges', () => {
    const plan = planContextPack(cyclic, 1000);
    expect(plan.cycles).toEqual([['src/a.ts', 'src/b.ts']]);
    expect(plan.entries.find((e) => e.path === 'src/a.ts')!.cycleWith).toEqual(['src/b.ts']);
    expect(plan.entries.find((e) => e.path === 'src/util.ts')!.cycleWith).toEqual([]);

    const graph = buildGraphData(plan);
    expect(graph.nodes.filter((n) => n.cyclic).map((n) => n.id).sort()).toEqual(['src/a.ts', 'src/b.ts']);
    expect(graph.edges.filter((e) => e.cyclic)).toHaveLength(2);
    expect(graph.edges.find((e) => e.from === 'src/b.ts' && e.to === 'src/util.ts')!.cyclic).toBe(false);
    expect(graph.summary).toContain('1 import cycle');
  });

  test('keeps every cycle member when the graph is trimmed to the top files', () => {
    const graph = buildGraphData(planContextPack(cyclic, 1000), 1);
    expect(graph.nodes.map((n) => n.id).sort()).toEqual(['src/a.ts', 'src/b.ts']);
    expect(graph.total).toBe(4);
  });

  test('file names cannot break out of the inline script, and the script parses', () => {
    const hostile = `src/</script><img src=x onerror=alert(1)>\u2028.ts`;
    const html = renderGraphHtml(buildGraphData(planContextPack([{ path: hostile, content: '' }], 100)), 'NONCE123');
    expect(html).not.toContain('</script><img');
    expect(html).toContain("script-src 'nonce-NONCE123'");
    expect(html).not.toMatch(/<script(?![^>]*nonce="NONCE123")/);
    const script = /<script nonce="NONCE123">([\s\S]*?)<\/script>/.exec(html)![1];
    expect(() => new vm.Script(script)).not.toThrow();
    expect(JSON.parse(scriptJson({ p: hostile }))).toEqual({ p: hostile });
  });
});
