import { createIgnoreMatcher } from '../src/context-pack/ignore';
import { folderPrefixes, languageForPath, packTokens, planContextPack } from '../src/context-pack/plan';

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
    expect(plan.entries[1].selection).toContain('larger than the whole budget');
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
});
