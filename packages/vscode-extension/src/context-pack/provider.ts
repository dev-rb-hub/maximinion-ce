import * as path from 'path';
import * as vscode from 'vscode';
import { RankedFile, rankFiles, SourceFile } from '@maximinion/librarian';
import { readForScan, ScanSkipReason } from '../guard/workspace-reader';
import { formatTokens } from '../payload';
import { createIgnoreMatcher, IGNORE_FILE } from './ignore';
import { ContextPackPlan, describeBudget, folderPrefixes, folderRelativePath, packTokens, PackEntry, selectPack } from './plan';

export const DEFAULT_INCLUDE = '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}';
export const DEFAULT_MAX_FILES = 2000;
// Dependencies and build output: large, generated, and rarely useful context.
export const SCAN_EXCLUDE = '**/{node_modules,.git,dist,out,build,coverage,.next,.vscode-test}/**';
const REBUILD_DELAY_MS = 1500;
const READ_CONCURRENCY = 16;

export interface ContextPackSettings {
  include: string;
  maxFiles: number;
  budget: number;
}

const SKIP_LABELS: Record<ScanSkipReason | 'ignored', string> = {
  ignored: `listed in ${IGNORE_FILE}`,
  sensitive: 'credential files',
  'too-large': 'too large',
  binary: 'binary',
  symlink: 'symlinks',
  'outside-workspace': 'outside the workspace',
  'not-a-file': 'not files',
  unreadable: 'unreadable',
};

interface ScanState {
  ranked: RankedFile[];
  uris: Map<string, vscode.Uri>;
  skipped: Map<ScanSkipReason | 'ignored', number>;
  truncated: boolean;
  folders: number;
}

export interface PackSnapshot {
  plan: ContextPackPlan;
  uriFor(entry: PackEntry): vscode.Uri | undefined;
}

/** Reads workspace files only through `readForScan()` and ranks them with the Librarian. */
async function scanWorkspace(settings: ContextPackSettings): Promise<ScanState> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const state: ScanState = { ranked: [], uris: new Map(), skipped: new Map(), truncated: false, folders: folders.length };
  if (folders.length === 0) return state;

  const ignores = new Map<string, (relativePath: string) => boolean>();
  for (const folder of folders) {
    const result = await readForScan(vscode.Uri.joinPath(folder.uri, IGNORE_FILE));
    ignores.set(folder.uri.toString(), result.ok ? createIgnoreMatcher(result.text) : () => false);
  }
  // Workspace folder names need not be unique, so repeated names get a number.
  const prefixes = new Map(
    folderPrefixes(folders.map((folder) => folder.name)).map((prefix, i) => [folders[i].uri.toString(), prefix]),
  );

  const maxFiles = Math.max(1, Math.floor(settings.maxFiles));
  const found = await vscode.workspace.findFiles(settings.include, SCAN_EXCLUDE, maxFiles + 1);
  state.truncated = found.length > maxFiles;
  const skip = (reason: ScanSkipReason | 'ignored') => state.skipped.set(reason, (state.skipped.get(reason) ?? 0) + 1);

  const candidates: Array<{ uri: vscode.Uri; key: string }> = [];
  for (const [i, uri] of found.slice(0, maxFiles).entries()) {
    // Keeps the extension host responsive on large workspaces.
    if (i > 0 && i % 200 === 0) await new Promise((resolve) => setImmediate(resolve));
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!folder) {
      skip('outside-workspace');
      continue;
    }
    const relative = folderRelativePath(folder.uri.path, uri.path);
    if (relative === undefined) {
      skip('outside-workspace');
      continue;
    }
    if (ignores.get(folder.uri.toString())?.(relative)) {
      skip('ignored');
      continue;
    }
    candidates.push({ uri, key: folders.length > 1 ? `${prefixes.get(folder.uri.toString())}/${relative}` : relative });
  }

  const files: SourceFile[] = [];
  for (let i = 0; i < candidates.length; i += READ_CONCURRENCY) {
    const batch = candidates.slice(i, i + READ_CONCURRENCY);
    const results = await Promise.all(batch.map(({ uri }) => readForScan(uri)));
    results.forEach((result, j) => {
      const { uri, key } = batch[j];
      if (!result.ok) {
        skip(result.reason);
        return;
      }
      files.push({ path: key, content: result.text, tokens: packTokens(key, result.text) });
      state.uris.set(key, uri);
    });
  }

  state.ranked = rankFiles(files, { roots: folders.length > 1 ? [...prefixes.values()] : [] });
  return state;
}

function describeSkipped(skipped: ScanState['skipped']): string {
  return [...skipped.entries()].map(([reason, count]) => `${count} ${SKIP_LABELS[reason]}`).join(', ');
}

/**
 * The Context Pack view: workspace files ranked by the Librarian, with the set that fits the
 * token budget marked. Builds lazily when the view is shown or a copy is requested, and
 * rebuilds (debounced) after saves while the view is visible.
 */
export class ContextPackProvider implements vscode.TreeDataProvider<PackEntry>, vscode.Disposable {
  public static readonly viewType = 'maximinion.contextPack';

  private readonly changed = new vscode.EventEmitter<void>();
  public readonly onDidChangeTreeData = this.changed.event;
  private readonly built = new vscode.EventEmitter<void>();
  /** Fires after the pack is rebuilt or re-selected. */
  public readonly onDidBuild = this.built.event;
  private view?: vscode.TreeView<PackEntry>;
  private scan?: ScanState;
  private plan?: ContextPackPlan;
  private stale = true;
  private building?: Promise<void>;
  private rerun = false;
  private timer?: ReturnType<typeof setTimeout>;
  private visibility?: vscode.Disposable;

  constructor(private readonly settings: () => ContextPackSettings) {}

  public attach(view: vscode.TreeView<PackEntry>): void {
    this.view = view;
    this.visibility = view.onDidChangeVisibility(() => {
      if (view.visible && this.stale) void this.refresh();
    });
    if (view.visible) void this.refresh();
  }

  public getTreeItem(entry: PackEntry): vscode.TreeItem {
    const directory = path.posix.dirname(entry.path);
    const item = new vscode.TreeItem(`${entry.rank}. ${path.posix.basename(entry.path)}`, vscode.TreeItemCollapsibleState.None);
    item.id = entry.path;
    item.description = `${entry.cycleWith.length > 0 ? '⟳ ' : ''}~${formatTokens(entry.tokens)} tokens${directory === '.' ? '' : ` · ${directory}`}`;
    item.iconPath = entry.included
      ? new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('testing.iconPassed'))
      : new vscode.ThemeIcon('circle-large-outline');
    item.contextValue = entry.included ? 'maximinion.packIncluded' : 'maximinion.packExcluded';

    const total = this.plan?.entries.length ?? 0;
    const tooltip = new vscode.MarkdownString();
    tooltip.appendMarkdown('**').appendText(entry.path).appendMarkdown('**\n\n');
    tooltip.appendText(
      `Rank ${entry.rank} of ${total} · importance ${entry.score.toFixed(2)} (1.00 = most imported) · ~${formatTokens(entry.tokens)} tokens`,
    );
    tooltip.appendMarkdown('\n\n').appendText(`Why: ${entry.reason}.`).appendMarkdown('\n\n').appendText(entry.selection);
    if (entry.cycleWith.length > 0) {
      tooltip
        .appendMarkdown('\n\n')
        .appendText(`⟳ Import cycle with ${entry.cycleWith.join(', ')}. These files import each other, directly or through others.`);
    }
    item.tooltip = tooltip;

    const uri = this.scan?.uris.get(entry.path);
    if (uri) item.command = { command: 'vscode.open', title: 'Open File', arguments: [uri] };
    return item;
  }

  public getChildren(entry?: PackEntry): PackEntry[] {
    return entry ? [] : this.plan?.entries ?? [];
  }

  /** Marks the pack out of date and rebuilds it shortly if the view is visible. */
  public schedule(): void {
    this.stale = true;
    clearTimeout(this.timer);
    if (this.view?.visible) this.timer = setTimeout(() => void this.refresh(), REBUILD_DELAY_MS);
  }

  /** Re-runs only the budget selection, for example after the token budget changes. */
  public reselect(): void {
    if (!this.scan) return;
    this.plan = selectPack(this.scan.ranked, this.settings().budget);
    this.render();
  }

  public async refresh(): Promise<void> {
    if (this.building) {
      this.rerun = true;
      return this.building;
    }
    clearTimeout(this.timer);
    this.building = this.build();
    try {
      await this.building;
    } finally {
      this.building = undefined;
    }
  }

  /** The current pack, rebuilt first if files changed since it was built. */
  public async snapshot(): Promise<PackSnapshot | undefined> {
    if (this.stale || !this.plan) await this.refresh();
    return this.current();
  }

  /** The pack as last built, without rebuilding. */
  public current(): PackSnapshot | undefined {
    const { plan, scan } = this;
    if (!plan || !scan) return undefined;
    return { plan, uriFor: (entry) => scan.uris.get(entry.path) };
  }

  private async build(): Promise<void> {
    do {
      this.rerun = false;
      this.stale = false;
      const run = async () => {
        try {
          this.scan = await scanWorkspace(this.settings());
          this.plan = selectPack(this.scan.ranked, this.settings().budget);
        } catch (error) {
          this.scan = undefined;
          this.plan = undefined;
          if (this.view) this.view.message = `Could not rank workspace files: ${error instanceof Error ? error.message : String(error)}`;
          return;
        }
        this.render();
      };
      await vscode.window.withProgress({ location: { viewId: ContextPackProvider.viewType } }, run);
    } while (this.rerun);
  }

  private render(): void {
    this.changed.fire();
    this.built.fire();
    if (!this.view || !this.plan || !this.scan) return;
    this.view.message = this.summary(this.plan, this.scan);
  }

  private summary(plan: ContextPackPlan, scan: ScanState): string {
    if (scan.folders === 0) return 'Open a folder to rank its files for AI context.';
    const parts: string[] = [];
    if (plan.entries.length === 0) {
      parts.push('No matching files. Check the maximinion.contextPack.include setting.');
    } else {
      parts.push(describeBudget(plan));
    }
    if (plan.cycles.length > 0) {
      parts.push(
        `⟳ ${plan.cycles.length} import cycle${plan.cycles.length === 1 ? '' : 's'} (marked ⟳; see Show Dependency Graph).`,
      );
    }
    if (scan.skipped.size > 0) parts.push(`Not read: ${describeSkipped(scan.skipped)}.`);
    if (scan.truncated) parts.push(`Only the first ${formatTokens(this.settings().maxFiles)} files were ranked.`);
    return parts.join(' ');
  }

  public dispose(): void {
    clearTimeout(this.timer);
    this.visibility?.dispose();
    this.changed.dispose();
    this.built.dispose();
  }
}
