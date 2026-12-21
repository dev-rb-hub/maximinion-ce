import { RankedFile, rankFiles, selectWithinBudget, SourceFile } from '@maximinion/librarian';
import { estimateTokens, formatTokens } from '../payload';

export interface PackEntry extends RankedFile {
  included: boolean;
  /** Why the file is or is not in the pack. */
  selection: string;
}

export interface ContextPackPlan {
  entries: PackEntry[];
  budget: number;
  totalTokens: number;
  includedCount: number;
  method: 'exact' | 'greedy' | 'none';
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
  if (budget <= 0) {
    return {
      entries: ranked.map((file) => ({ ...file, included: false, selection: 'Set a token budget to build a pack' })),
      budget,
      totalTokens: 0,
      includedCount: 0,
      method: 'none',
    };
  }

  const result = selectWithinBudget(ranked, budget);
  const chosen = new Set(result.selected.map((file) => file.path));
  const entries = ranked.map((file) => {
    const included = chosen.has(file.path);
    let selection: string;
    if (included) selection = 'In the pack';
    else if (file.tokens > budget) selection = `Not in the pack: larger than the whole budget (~${formatTokens(budget)} tokens)`;
    else selection = 'Not in the pack: the chosen files give more importance within the budget';
    return { ...file, included, selection };
  });
  return {
    entries,
    budget,
    totalTokens: result.totalTokens,
    includedCount: chosen.size,
    method: result.method,
  };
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
