import * as path from 'path';
import { findImportCycles, RankedFile, rankFiles, selectWithinBudget, SourceFile } from '@maximinion/librarian';
import { estimateTokens, formatTokens } from '../payload';

/**
 * Folder-relative path (with `/` separators) of a file URI path, or undefined if it is not inside
 * the folder. On Windows, VS Code can report the same drive as `/C:/` for a workspace folder and
 * `/c:/` for files found in it, so drive letters are compared case-insensitively.
 */
export function folderRelativePath(folderPath: string, filePath: string): string | undefined {
  const normalize = (p: string) => p.replace(/^\/([A-Za-z]):/, (_match, drive: string) => `/${drive.toLowerCase()}:`);
  const relative = path.posix.relative(normalize(folderPath), normalize(filePath));
  if (!relative || relative === '..' || relative.startsWith('../') || path.posix.isAbsolute(relative)) return undefined;
  return relative;
}

export interface PackEntry extends RankedFile {
  included: boolean;
  /** Why the file is or is not in the pack. */
  selection: string;
  /** Other files in the same import cycle; empty when the file is in none. */
  cycleWith: string[];
}

export interface ContextPackPlan {
  entries: PackEntry[];
  budget: number;
  totalTokens: number;
  includedCount: number;
  method: 'exact' | 'greedy' | 'none';
  /** Import cycles: groups of files that import each other, directly or indirectly. */
  cycles: string[][];
}

const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescriptreact',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascriptreact',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  md: 'markdown',
  py: 'python',
  go: 'go',
  rs: 'rust',
  java: 'java',
  cs: 'csharp',
  css: 'css',
  html: 'html',
  yml: 'yaml',
  yaml: 'yaml',
};

/** Language id for Copy for AI code fences, from the file extension. */
export function languageForPath(path: string): string {
  const extension = /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  return EXTENSION_LANGUAGES[extension] ?? '';
}

/** Estimated tokens a file adds to a Copy for AI payload, including its heading and code fence. */
export function packTokens(path: string, text: string): number {
  return estimateTokens(text) + estimateTokens(`### ${path}\n\n\`\`\`${languageForPath(path)}\n\n\`\`\`\n\n`);
}

/** Picks the files with the most combined Librarian importance that fit the token budget. */
export function selectPack(ranked: RankedFile[], budget: number): ContextPackPlan {
  const cycles = findImportCycles(ranked);
  const groupOf = new Map(cycles.flatMap((group) => group.map((member) => [member, group] as const)));
  const cycleWith = (file: RankedFile) => (groupOf.get(file.path) ?? []).filter((member) => member !== file.path);
  if (budget <= 0) {
    return {
      entries: ranked.map((file) => ({
        ...file,
        included: false,
        selection: 'Not in the pack: the token budget is off. Use Set Token Budget to choose one.',
        cycleWith: cycleWith(file),
      })),
      budget,
      totalTokens: 0,
      includedCount: 0,
      method: 'none',
      cycles,
    };
  }

  const result = selectWithinBudget(ranked, budget);
  const chosen = new Set(result.selected.map((file) => file.path));
  const entries = ranked.map((file) => {
    const included = chosen.has(file.path);
    let selection: string;
    if (included) selection = '✓ In the pack.';
    else if (file.tokens > budget) {
      selection =
        `Not in the pack: it needs ~${formatTokens(file.tokens)} tokens, more than your whole budget ` +
        `(~${formatTokens(budget)}). Raise the token budget to include it.`;
    } else {
      selection = 'Not in the pack: it would go over your token budget, and more important files used the space.';
    }
    return { ...file, included, selection, cycleWith: cycleWith(file) };
  });
  return {
    entries,
    budget,
    totalTokens: result.totalTokens,
    includedCount: chosen.size,
    method: result.method,
    cycles,
  };
}

/** Plain-English summary of how the pack uses the token budget, for the view and notifications. */
export function describeBudget(plan: ContextPackPlan): string {
  const total = plan.entries.length;
  if (total === 0) return 'No files to rank.';
  if (plan.method === 'none') {
    return `${total} files ranked. Your token budget is off, so nothing is picked: use Set Token Budget (gauge icon) to choose one.`;
  }
  const files = (count: number) => `${count} file${count === 1 ? '' : 's'}`;
  const percent = Math.round((plan.totalTokens / plan.budget) * 100);
  const left = total - plan.includedCount;
  return (
    `✓ ${files(plan.includedCount)} in the pack, using ~${formatTokens(plan.totalTokens)} of your ` +
    `~${formatTokens(plan.budget)}-token budget (${percent}%).` +
    (left > 0 ? ` ${files(left)} left out to stay within budget.` : ' Everything fits.')
  );
}

/** Ready-made token budgets, with a rough size so the numbers mean something. */
export const BUDGET_PRESETS = [4000, 8000, 16000, 32000, 128000];

export function describeBudgetSize(tokens: number): string {
  // ~4 characters per token; a typical line of code is ~40 characters.
  return `about ${formatTokens(Math.round((tokens * 4) / 1024))} KB or ${formatTokens(Math.round(tokens / 10))} lines of code`;
}

/**
 * Path prefixes for workspace folders in a multi-root workspace. Names can repeat, so repeated
 * names get a number, chosen so no prefix equals another folder's name or prefix.
 */
export function folderPrefixes(names: string[]): string[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  const used = new Set<string>();
  return names.map((name) => {
    let prefix = name;
    for (let n = 2; counts.get(name)! > 1 && (prefix === name || used.has(prefix) || counts.has(prefix)); n++) {
      prefix = `${name} (${n})`;
    }
    used.add(prefix);
    return prefix;
  });
}

export function planContextPack(files: SourceFile[], budget: number): ContextPackPlan {
  return selectPack(rankFiles(files), budget);
}
