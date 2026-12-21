/**
 * `.maximinionignore` support: a gitignore-style subset. Each line is a pattern; `#` starts a
 * comment, `!` re-includes, a trailing `/` matches folders only, a `/` at the start or in the
 * middle anchors the pattern to the folder root, `*` and `?` stay within one path segment, and
 * `**` spans segments. The last matching line wins, and as in Git, a file inside an ignored
 * folder cannot be re-included.
 *
 * The file comes from the workspace, so matching avoids regular expressions built from it and
 * the rules are size-limited: the cost of checking a path stays small whatever the file holds.
 */

export const IGNORE_FILE = '.maximinionignore';

export const IGNORE_LIMITS = {
  /** Lines after this are not read. */
  maxRules: 500,
  /** Longer lines are skipped. */
  maxRuleLength: 512,
  /** Rules with more `/`-separated segments are skipped. */
  maxSegments: 32,
  /**
   * Matching steps one matcher may spend. Past it, every further path counts as ignored, so a
   * hostile file can only hide the workspace's own files, never hang the editor.
   */
  maxSteps: 20_000_000,
};

interface Meter {
  left: number;
}

interface IgnoreRule {
  negate: boolean;
  folderOnly: boolean;
  segments: string[];
}

/** `*` and `?` wildcard match within one segment, without exponential backtracking. */
function matchSegment(pattern: string, text: string, meter: Meter): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let resume = 0;
  while (t < text.length) {
    if (--meter.left < 0) return false;
    if (p < pattern.length && (pattern[p] === '?' || pattern[p] === text[t])) {
      p++;
      t++;
    } else if (p < pattern.length && pattern[p] === '*') {
      star = p++;
      resume = t;
    } else if (star >= 0) {
      p = star + 1;
      t = ++resume;
    } else {
      return false;
    }
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}

/** For each `i`, whether the pattern matches exactly the first `i` path segments. */
function prefixMatches(pattern: string[], path: string[], meter: Meter): boolean[] {
  let row = new Array<boolean>(path.length + 1).fill(false);
  row[0] = true;
  pattern.forEach((segment, s) => {
    if (!row.some(Boolean)) return;
    const next = new Array<boolean>(path.length + 1).fill(false);
    if (segment === '**') {
      // A trailing `**` (as in `dir/**`) matches what is inside a folder, not the folder itself.
      const trailing = s === pattern.length - 1;
      for (let i = 0; i <= path.length; i++) {
        next[i] = (i > 0 && (next[i - 1] || (trailing && row[i - 1]))) || (!trailing && row[i]);
      }
    } else {
      for (let i = 1; i <= path.length; i++) next[i] = row[i - 1] && matchSegment(segment, path[i - 1], meter);
    }
    row = next;
  });
  return row;
}

function parseLine(raw: string): IgnoreRule | undefined {
  let line = raw.replace(/\r$/, '');
  if (!line.trim() || line.startsWith('#') || line.length > IGNORE_LIMITS.maxRuleLength) return undefined;
  line = line.trimEnd();

  const negate = line.startsWith('!');
  if (negate) line = line.slice(1);
  if (line.startsWith('\\#') || line.startsWith('\\!')) line = line.slice(1);

  const folderOnly = line.endsWith('/');
  if (folderOnly) line = line.slice(0, -1);
  const anchored = line.includes('/');
  const segments = line
    .split('/')
    .filter(Boolean)
    // Runs of `*` within a segment mean the same as one, and consecutive `**` segments as one.
    .map((segment) => (segment === '**' ? segment : segment.replace(/\*+/g, '*')))
    .filter((segment, i, all) => !(segment === '**' && all[i - 1] === '**'));
  if (segments.length === 0 || segments.length > IGNORE_LIMITS.maxSegments) return undefined;
  return { negate, folderOnly, segments: anchored || segments[0] === '**' ? segments : ['**', ...segments] };
}

/** Returns a function that tells whether a folder-relative file path (with `/` separators) is ignored. */
export function createIgnoreMatcher(text: string): (relativePath: string) => boolean {
  const rules = text
    .split('\n', IGNORE_LIMITS.maxRules)
    .flatMap((line) => parseLine(line) ?? []);
  if (rules.length === 0) return () => false;

  const meter: Meter = { left: IGNORE_LIMITS.maxSteps };
  const matchesExactly = (rule: IgnoreRule, path: string[]): boolean => {
    const last = rule.segments[rule.segments.length - 1];
    if (last !== '**' && !matchSegment(last, path[path.length - 1], meter)) return false;
    return prefixMatches(rule.segments, path, meter)[path.length];
  };
  // Last match wins, so only rules that would flip the current outcome need checking.
  const decide = (path: string[], isFile: boolean): boolean => {
    let ignored = false;
    for (const rule of rules) {
      if (rule.negate !== ignored || (isFile && rule.folderOnly)) continue;
      if (matchesExactly(rule, path)) ignored = !rule.negate;
    }
    return ignored;
  };
  // As in Git, a file inside an ignored folder cannot be re-included, so folders are checked
  // first (once each, shared by every file inside them).
  const folders = new Map<string, boolean>();
  const folderIgnored = (path: string[], depth: number): boolean => {
    if (depth === 0) return false;
    const key = path.slice(0, depth).join('/');
    let ignored = folders.get(key);
    if (ignored === undefined) {
      ignored = folderIgnored(path, depth - 1) || decide(path.slice(0, depth), false);
      folders.set(key, ignored);
    }
    return ignored;
  };

  return (relativePath) => {
    const path = relativePath.split('/').filter(Boolean);
    if (path.length === 0) return false;
    const ignored = folderIgnored(path, path.length - 1) || decide(path, true);
    return meter.left < 0 || ignored;
  };
}
