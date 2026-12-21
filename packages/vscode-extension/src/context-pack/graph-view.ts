import * as vscode from 'vscode';
import { buildGraphData, renderGraphHtml } from './graph';
import { ContextPackProvider } from './provider';

function nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

/** One dependency graph panel, kept up to date as the Context Pack rebuilds. */
export class DependencyGraphPanel implements vscode.Disposable {
  public static readonly viewType = 'maximinion.dependencyGraph';
  private panel?: vscode.WebviewPanel;
  private readonly subscriptions: vscode.Disposable[] = [];

  constructor(private readonly pack: ContextPackProvider) {
    this.subscriptions.push(pack.onDidBuild(() => this.update()));
  }

  public async show(): Promise<void> {
    const snapshot = await this.pack.snapshot();
    if (!snapshot) {
      void vscode.window.showWarningMessage('MaxiMinion: Could not build the Context Pack. See the Context Pack view for details.');
      return;
    }
    if (this.panel) {
      this.panel.reveal();
      this.update();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      DependencyGraphPanel.viewType,
      'MaxiMinion: Dependency Graph',
      vscode.ViewColumn.Active,
      { enableScripts: true, localResourceRoots: [], retainContextWhenHidden: true },
    );
    this.panel = panel;
    panel.webview.html = renderGraphHtml(buildGraphData(snapshot.plan), nonce());
    panel.webview.onDidReceiveMessage((message: unknown) => this.onMessage(message));
    panel.onDidDispose(() => {
      if (this.panel === panel) this.panel = undefined;
    });
  }

  private update(): void {
    const snapshot = this.pack.current();
    if (this.panel && snapshot) {
      void this.panel.webview.postMessage({ type: 'data', data: buildGraphData(snapshot.plan) });
    }
  }

  // The webview is treated as untrusted: it can only ask to open a file that is in the current pack.
  private onMessage(message: unknown): void {
    if (typeof message !== 'object' || message === null) return;
    const { command, path } = message as { command?: unknown; path?: unknown };
    if (command !== 'open' || typeof path !== 'string') return;
    const snapshot = this.pack.current();
    const entry = snapshot?.plan.entries.find((candidate) => candidate.path === path);
    const uri = entry && snapshot?.uriFor(entry);
    if (uri) void vscode.commands.executeCommand('vscode.open', uri, { preview: true });
  }

  public dispose(): void {
    this.panel?.dispose();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }
}
