type CommandHandler = (...args: unknown[]) => unknown;

interface MockDocument {
  getText: (range?: unknown) => string;
  languageId: string;
  uri: { fsPath: string; scheme: string; toString: () => string };
  fileName: string;
  positionAt: (offset: number) => { offset: number };
}

function makeDocument(text: string, path = 'test.ts', languageId = 'typescript'): MockDocument {
  return {
    getText: () => text,
    languageId,
    uri: { fsPath: path, scheme: 'file', toString: () => `file:///${path}` },
    fileName: path,
    positionAt: (offset: number) => ({ offset }),
  };
}

const commandHandlers = new Map<string, CommandHandler>();
const configValues: Record<string, unknown> = {};
const workspaceStateValues: Record<string, unknown> = {};
// Values from a workspace's .vscode/settings.json; `get` applies them like a host that ignores setting scopes.
const workspaceConfigValues: Record<string, unknown> = {};
const globalStateValues: Record<string, unknown> = {};
const diagnosticCollection = { set: jest.fn(), delete: jest.fn(), dispose: jest.fn() };
const statusBarItem = {
  text: '',
  tooltip: '',
  name: '',
  command: '',
  backgroundColor: undefined as unknown,
  show: jest.fn(),
  hide: jest.fn(),
  dispose: jest.fn(),
};
const disposable = () => ({ dispose: jest.fn() });
const contextPackView = { visible: false, message: '', onDidChangeVisibility: jest.fn(disposable), dispose: jest.fn() };
const graphPanel = {
  webview: { html: '', onDidReceiveMessage: jest.fn(), postMessage: jest.fn() },
  onDidDispose: jest.fn(),
  reveal: jest.fn(),
  dispose: jest.fn(),
};
const configUpdate = jest.fn(async (key: string, value: unknown) => {
  configValues[key] = value;
});
// The chat tool and participant handler registered by the last activate().
const chatRegistrations: { tool?: any; handler?: any } = {};

class MockWorkspaceEdit {
  public replacements: Array<{ uri: unknown; range: unknown; text: string }> = [];
  replace(uri: unknown, range: unknown, text: string): void {
    this.replacements.push({ uri, range, text });
  }
}

const mockVscode = {
  commands: {
    registerCommand: jest.fn((id: string, handler: CommandHandler) => {
      commandHandlers.set(id, handler);
      return { dispose: jest.fn() };
    }),
    executeCommand: jest.fn(),
  },
  env: {
    clipboard: { writeText: jest.fn() },
    openExternal: jest.fn(),
  },
  Uri: {
    parse: jest.fn((value: string) => ({ value })),
    joinPath: jest.fn((base: { path: string }, ...parts: string[]) => ({ scheme: 'file', path: [base.path, ...parts].join('/') })),
  },
  FileType: { File: 1, Directory: 2 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ViewColumn: { Active: -1 },
  ProgressLocation: { Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  CodeActionKind: { QuickFix: 'quickfix' },
  ThemeColor: class {
    constructor(public id: string) {}
  },
  Range: class {
    constructor(public start: unknown, public end: unknown) {}
  },
  Diagnostic: class {
    public source?: string;
    public code?: string;
    constructor(public range: unknown, public message: string, public severity: number) {}
  },
  CodeAction: class {
    public edit?: MockWorkspaceEdit;
    public diagnostics?: unknown[];
    public isPreferred?: boolean;
    constructor(public title: string, public kind: string) {}
  },
  WorkspaceEdit: MockWorkspaceEdit,
  EventEmitter: class {
    public event = jest.fn(disposable);
    public fire = jest.fn();
    public dispose = jest.fn();
  },
  TreeItem: class {
    constructor(public label: string, public collapsibleState: number) {}
  },
  TreeItemCollapsibleState: { None: 0 },
  ThemeIcon: class {
    constructor(public id: string, public color?: unknown) {}
  },
  MarkdownString: class {
    public value = '';
    appendMarkdown(text: string) {
      this.value += text;
      return this;
    }
    appendText(text: string) {
      this.value += text;
      return this;
    }
  },
  languages: {
    createDiagnosticCollection: jest.fn(() => diagnosticCollection),
    registerCodeActionsProvider: jest.fn(disposable),
  },
  lm: {
    registerTool: jest.fn((_name: string, tool: unknown) => {
      chatRegistrations.tool = tool;
      return { dispose: jest.fn() };
    }),
  },
  chat: {
    createChatParticipant: jest.fn((_id: string, handler: unknown) => {
      chatRegistrations.handler = handler;
      return { dispose: jest.fn() };
    }),
  },
  LanguageModelToolResult: class {
    constructor(public content: Array<{ value: string }>) {}
  },
  LanguageModelTextPart: class {
    constructor(public value: string) {}
  },
  LanguageModelChatMessage: { User: (content: string) => ({ role: 'user', content }) },
  window: {
    activeTextEditor: undefined as { document: MockDocument; selection?: unknown } | undefined,
    showInformationMessage: jest.fn(),
    showTextDocument: jest.fn(),
    showWarningMessage: jest.fn(),
    showQuickPick: jest.fn(),
    withProgress: jest.fn((_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task({ report: jest.fn() }, { onCancellationRequested: jest.fn() }),
    ),
    registerWebviewViewProvider: jest.fn(disposable),
    createWebviewPanel: jest.fn(() => graphPanel),
    createTreeView: jest.fn(() => contextPackView),
    createStatusBarItem: jest.fn(() => statusBarItem),
    onDidChangeActiveTextEditor: jest.fn(disposable),
    onDidChangeTextEditorSelection: jest.fn(disposable),
    createOutputChannel: jest.fn((name: string) => ({
      name,
      appendLine: jest.fn(),
      info: jest.fn(),
      show: jest.fn(),
      dispose: jest.fn(),
    })),
  },
  workspace: {
    textDocuments: [] as MockDocument[],
    fs: { stat: jest.fn(), readFile: jest.fn() },
    asRelativePath: jest.fn((uri: { fsPath?: string; path?: string }) => uri.fsPath ?? uri.path),
    openTextDocument: jest.fn(),
    getConfiguration: jest.fn(() => ({
      get: jest.fn(
        (key: string, defaultValue: unknown) => workspaceConfigValues[key] ?? configValues[key] ?? defaultValue,
      ),
      inspect: jest.fn((key: string) => ({
        key,
        globalValue: configValues[key],
        workspaceValue: workspaceConfigValues[key],
      })),
      update: configUpdate,
    })),
    onDidChangeConfiguration: jest.fn(disposable),
    onDidOpenTextDocument: jest.fn(disposable),
    onDidChangeTextDocument: jest.fn(disposable),
    onDidCloseTextDocument: jest.fn(disposable),
    onDidGrantWorkspaceTrust: jest.fn(disposable),
    onDidChangeWorkspaceFolders: jest.fn(disposable),
    onDidSaveTextDocument: jest.fn(disposable),
    onDidCreateFiles: jest.fn(disposable),
    onDidDeleteFiles: jest.fn(disposable),
    onDidRenameFiles: jest.fn(disposable),
    findFiles: jest.fn(async () => [] as unknown[]),
    getWorkspaceFolder: jest.fn((uri: { path?: string }): unknown =>
      (mockVscode.workspace.workspaceFolders as Array<{ uri: { path: string } }> | undefined)?.find((folder) =>
        uri.path?.startsWith(`${folder.uri.path}/`),
      ),
    ),
    createFileSystemWatcher: jest.fn(() => ({
      onDidChange: jest.fn(disposable),
      onDidCreate: jest.fn(disposable),
      onDidDelete: jest.fn(disposable),
      dispose: jest.fn(),
    })),
    registerTextDocumentContentProvider: jest.fn(disposable),
    isTrusted: true,
    workspaceFolders: undefined as Array<{ uri: { path: string }; name: string }> | undefined,
    workspaceFile: undefined as { scheme: string; path: string } | undefined,
  },
};

jest.mock('vscode', () => mockVscode, { virtual: true });

function activityLines(): string[] {
  const channel = (mockVscode.window.createOutputChannel.mock.results as Array<{ value: any }>)
    .map((result) => result.value)
    .filter((value) => value.name === 'MaxiMinion Activity')
    .pop();
  return channel ? (channel.info.mock.calls as string[][]).map((call) => call[0]) : [];
}

describe('MaxiMinion VS Code commands', () => {
  const sourceText = 'const apiKey = "sk-proj-abcdef1234567890abcdef1234567890";';

  beforeEach(() => {
    jest.clearAllMocks();
    commandHandlers.clear();
    for (const key of Object.keys(configValues)) delete configValues[key];
    for (const key of Object.keys(workspaceConfigValues)) delete workspaceConfigValues[key];
    for (const key of Object.keys(globalStateValues)) delete globalStateValues[key];
    for (const key of Object.keys(workspaceStateValues)) delete workspaceStateValues[key];
    mockVscode.workspace.isTrusted = true;
    mockVscode.workspace.workspaceFolders = undefined;
    mockVscode.workspace.workspaceFile = undefined;
    mockVscode.workspace.fs.stat.mockReset();
    mockVscode.workspace.fs.readFile.mockReset();
    mockVscode.workspace.textDocuments = [];
    mockVscode.window.showInformationMessage.mockResolvedValue(undefined);
    mockVscode.window.showWarningMessage.mockResolvedValue(undefined);
    mockVscode.window.activeTextEditor = { document: makeDocument(sourceText) };
    mockVscode.workspace.openTextDocument.mockResolvedValue({ uri: 'untitled:preview' });
    jest.resetModules();
    jest.doMock('vscode', () => mockVscode, { virtual: true });

    const { activate } = require('../src/extension') as typeof import('../src/extension');
    activate({
      subscriptions: [],
      globalState: {
        get: (key: string) => globalStateValues[key],
        update: jest.fn((key: string, value: unknown) => {
          globalStateValues[key] = value;
          return Promise.resolve();
        }),
      },
      workspaceState: {
        get: (key: string) => workspaceStateValues[key],
        update: jest.fn((key: string, value: unknown) => {
          workspaceStateValues[key] = value;
          return Promise.resolve();
        }),
      },
    } as unknown as import('vscode').ExtensionContext);
  });

  test('opens a sanitized preview without editing the source document', async () => {
    const handler = commandHandlers.get('maximinion.sanitizeActiveFile');
    expect(handler).toBeDefined();

    await handler!();

    expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
      content: expect.not.stringContaining('sk-proj-abcdef1234567890abcdef1234567890'),
      language: 'typescript',
    });
    expect(mockVscode.window.showTextDocument).toHaveBeenCalledWith(
      { uri: 'untitled:preview' },
      { preview: true },
    );
  });

  test('copies only sanitized text to the clipboard', async () => {
    const handler = commandHandlers.get('maximinion.copySanitizedActiveFile');
    expect(handler).toBeDefined();

    await handler!();

    expect(mockVscode.env.clipboard.writeText).toHaveBeenCalledWith(
      expect.not.stringContaining('sk-proj-abcdef1234567890abcdef1234567890'),
    );
  });

  test('ignores workspace settings that try to turn off secret redaction', async () => {
    workspaceConfigValues['secretScrubbing.enabled'] = false;

    await commandHandlers.get('maximinion.copySanitizedActiveFile')!();
    await commandHandlers.get('maximinion.copyForAI')!();

    for (const [text] of mockVscode.env.clipboard.writeText.mock.calls as any[]) {
      expect(text).not.toContain('sk-proj-abcdef1234567890abcdef1234567890');
    }
    expect(mockVscode.env.clipboard.writeText).toHaveBeenCalledTimes(2);
  });

  test('still lets the user turn off secret redaction in user settings', async () => {
    configValues['secretScrubbing.enabled'] = false;

    await commandHandlers.get('maximinion.copySanitizedActiveFile')!();

    expect(mockVscode.env.clipboard.writeText).toHaveBeenCalledWith(sourceText);
  });

  test('warns and does nothing when there is no active editor', async () => {
    mockVscode.window.activeTextEditor = undefined;
    const handler = commandHandlers.get('maximinion.sanitizeActiveFile');

    await handler!();

    expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
      'MaxiMinion: Open a text document before sanitizing.',
    );
    expect(mockVscode.workspace.openTextDocument).not.toHaveBeenCalled();
  });

  test('registers a webview view provider for the sidebar', () => {
    expect(mockVscode.window.registerWebviewViewProvider).toHaveBeenCalledWith(
      'maximinion.sidebar',
      expect.anything(),
    );
  });

  test('openSettings opens the maximinion settings section', async () => {
    const handler = commandHandlers.get('maximinion.openSettings');
    expect(handler).toBeDefined();

    await handler!();

    expect(mockVscode.commands.executeCommand).toHaveBeenCalledWith(
      'workbench.action.openSettings',
      'maximinion',
    );
  });

  test('sidebar webview re-renders when a maximinion setting changes', () => {
    const provider = (mockVscode.window.registerWebviewViewProvider.mock.calls as any[])[0][1];
    const fakeWebviewView = {
      webview: { options: undefined as unknown, html: '', onDidReceiveMessage: jest.fn() },
      onDidDispose: jest.fn(),
    };

    provider.resolveWebviewView(fakeWebviewView);
    expect(fakeWebviewView.webview.html).toContain('Report format: json');

    configValues['manifest.exportFormat'] = 'markdown';
    const configCalls = mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[];
    const configCallback = configCalls[configCalls.length - 1][0];
    configCallback({ affectsConfiguration: () => true });

    expect(fakeWebviewView.webview.html).toContain('Report format: markdown');
  });

  test('runRefinerOnActiveFile opens a preview containing only the refined text', async () => {
    const handler = commandHandlers.get('maximinion.runRefinerOnActiveFile');
    expect(handler).toBeDefined();

    await handler!();

    expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
      content: expect.not.stringContaining('sk-proj-abcdef1234567890abcdef1234567890'),
      language: 'typescript',
    });
    const outputChannel = mockVscode.window.createOutputChannel.mock.results[0].value;
    expect(outputChannel.appendLine).toHaveBeenCalledWith(expect.stringContaining('"entropy"'));
    expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringMatching(
        /^MaxiMinion: Refiner complete: signal (LOW|MEDIUM|HIGH), \d+ value\(s\) redacted, \d+\.\d% (smaller|larger)\./,
      ),
      'Show Report',
      'What does this mean?',
    );
    expect(outputChannel.appendLine).toHaveBeenCalledWith(expect.stringMatching(/-> (LOW|MEDIUM|HIGH) signal:/));
  });

  test('runRefinerOnActiveFile skips secret scrubbing and entropy scoring when disabled', async () => {
    configValues['secretScrubbing.enabled'] = false;
    configValues['entropyScoring.enabled'] = false;
    const handler = commandHandlers.get('maximinion.runRefinerOnActiveFile');

    await handler!();

    expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
      content: expect.stringContaining('sk-proj-abcdef1234567890abcdef1234567890'),
      language: 'typescript',
    });
  });

  test('runRefinerOnActiveFile logs a markdown report when the export format setting is markdown', async () => {
    configValues['manifest.exportFormat'] = 'markdown';
    const handler = commandHandlers.get('maximinion.runRefinerOnActiveFile');

    await handler!();

    const outputChannel = mockVscode.window.createOutputChannel.mock.results[0].value;
    expect(outputChannel.appendLine).toHaveBeenCalledWith(expect.stringContaining('# MaxiMinion Refiner Report'));
  });

  test('runRefinerOnActiveFile warns and does nothing when there is no active editor', async () => {
    mockVscode.window.activeTextEditor = undefined;
    const handler = commandHandlers.get('maximinion.runRefinerOnActiveFile');

    await handler!();

    expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
      'MaxiMinion: Open a text document before running the Refiner.',
    );
    expect(mockVscode.workspace.openTextDocument).not.toHaveBeenCalled();
  });

  test('skips scrubbing when secretScrubbing.enabled is false', async () => {
    configValues['secretScrubbing.enabled'] = false;
    const handler = commandHandlers.get('maximinion.sanitizeActiveFile');

    await handler!();

    expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
      content: sourceText,
      language: 'typescript',
    });
  });

  describe('Copy for AI', () => {
    test('copies a sanitized, fenced block of the active file and reports token estimates', async () => {
      await commandHandlers.get('maximinion.copyForAI')!();

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### test.ts');
      expect(copied).toContain('```typescript');
      expect(copied).toContain('[REDACTED_API_KEY]');
      expect(copied).not.toContain('sk-proj-abcdef1234567890abcdef1234567890');
      expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
        expect.stringMatching(/^MaxiMinion: Copied for AI: 1 source\(s\), 1 value\(s\) redacted, ~\d+ → ~\d+ tokens\.$/),
      );
    });

    test('copies only the selection when text is selected', async () => {
      mockVscode.window.activeTextEditor = {
        document: { ...makeDocument(sourceText), getText: (range?: unknown) => (range ? 'const a = 1;' : sourceText) },
        selection: { isEmpty: false, start: { line: 4 }, end: { line: 6 } },
      };

      await commandHandlers.get('maximinion.copyForAI')!();

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### test.ts (lines 5-7)');
      expect(copied).toContain('const a = 1;');
      expect(copied).not.toContain('apiKey');
    });

    test('combines files selected in the Explorer and skips folders', async () => {
      const fileA = makeDocument('export const a = 1;', 'src/a.ts');
      const fileB = makeDocument('# Notes', 'docs/b.md', 'markdown');
      const folder = makeDocument('', 'src');
      mockVscode.workspace.fs.stat.mockImplementation(async (uri: unknown) => ({
        type: uri === folder.uri ? mockVscode.FileType.Directory : mockVscode.FileType.File,
      }));
      mockVscode.workspace.openTextDocument.mockImplementation(async (uri: unknown) =>
        uri === fileA.uri ? fileA : fileB,
      );

      await commandHandlers.get('maximinion.copyForAI')!(fileA.uri, [fileA.uri, folder.uri, fileB.uri]);

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### src/a.ts');
      expect(copied).toContain('### docs/b.md');
      expect(copied).toContain('```markdown');
      expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
        expect.stringContaining('Copied for AI: 2 source(s)'),
      );
    });

    test('copies the whole file from the Explorer even when it is the active editor with a selection', async () => {
      const active = {
        ...makeDocument(sourceText),
        getText: (range?: unknown) => (range ? 'const a = 1;' : sourceText),
      };
      mockVscode.window.activeTextEditor = {
        document: active,
        selection: { isEmpty: false, start: { line: 0 }, end: { line: 0 } },
      };
      mockVscode.workspace.fs.stat.mockResolvedValue({ type: mockVscode.FileType.File });
      mockVscode.workspace.openTextDocument.mockResolvedValue(active);

      await commandHandlers.get('maximinion.copyForAI')!(active.uri, [active.uri]);

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### test.ts\n');
      expect(copied).toContain('[REDACTED_API_KEY]');
    });

    test('warns when the payload exceeds the token budget', async () => {
      configValues['tokenBudget'] = 1;

      await commandHandlers.get('maximinion.copyForAI')!();

      expect(mockVscode.env.clipboard.writeText).toHaveBeenCalled();
      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining('exceeds your token budget of ~1'),
        'Change Budget',
      );
    });

    test('warns when there is no active editor or selected file', async () => {
      mockVscode.window.activeTextEditor = undefined;

      await commandHandlers.get('maximinion.copyForAI')!();

      expect(mockVscode.env.clipboard.writeText).not.toHaveBeenCalled();
      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        'MaxiMinion: Open a file or select files in the Explorer before using Copy for AI.',
      );
    });
  });

  describe('status bar', () => {
    test('shows the estimated token count for the active file', () => {
      expect(statusBarItem.text).toMatch(/^\$\(shield\) ~\d+ tokens$/);
      expect(statusBarItem.command).toBe('maximinion.copyForAI');
      expect(statusBarItem.show).toHaveBeenCalled();
    });

    test('hides when disabled in settings', () => {
      configValues['statusBar.enabled'] = false;
      const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];
      configCallback({ affectsConfiguration: () => true });

      expect(statusBarItem.hide).toHaveBeenCalled();
    });
  });

  describe('inline secret diagnostics', () => {
    function refreshWith(document: MockDocument) {
      const openCallback = (mockVscode.workspace.onDidOpenTextDocument.mock.calls as any[])[0][0];
      openCallback(document);
      const calls = diagnosticCollection.set.mock.calls;
      return calls[calls.length - 1][1] as Array<{
        range: { start: { offset: number }; end: { offset: number } };
        code: string;
        source: string;
        severity: number;
      }>;
    }

    test('flags only the secret value and offers a redact quick fix', () => {
      const document = makeDocument(sourceText);
      const [diagnostic, ...rest] = refreshWith(document);

      expect(rest).toHaveLength(0);
      expect(diagnostic.source).toBe('MaxiMinion');
      expect(diagnostic.severity).toBe(mockVscode.DiagnosticSeverity.Warning);
      expect(sourceText.slice(diagnostic.range.start.offset, diagnostic.range.end.offset)).toBe(
        'sk-proj-abcdef1234567890abcdef1234567890',
      );

      const provider = (mockVscode.languages.registerCodeActionsProvider.mock.calls as any[])[0][1];
      const [action] = provider.provideCodeActions(document, diagnostic.range, { diagnostics: [diagnostic] });
      expect(action.title).toBe('MaxiMinion: Redact with [REDACTED_API_KEY]');
      expect(action.edit.replacements).toEqual([
        { uri: document.uri, range: diagnostic.range, text: '[REDACTED_API_KEY]' },
      ]);
    });

    test('ignores environment variable references and low-confidence matches', () => {
      const diagnostics = refreshWith(
        makeDocument('const key = process.env.API_KEY;\nconst token = getToken();\n'),
      );

      expect(diagnostics).toEqual([]);
    });

    test('ignores workspace settings that try to hide secret warnings', () => {
      workspaceConfigValues['secretDiagnostics.enabled'] = false;
      workspaceConfigValues['secretDiagnostics.minConfidence'] = 1;

      expect(refreshWith(makeDocument(sourceText))).toHaveLength(1);
    });

    test('clears diagnostics when disabled in settings', () => {
      configValues['secretDiagnostics.enabled'] = false;
      const openCallback = (mockVscode.workspace.onDidOpenTextDocument.mock.calls as any[])[0][0];
      const document = makeDocument(sourceText);

      openCallback(document);

      expect(diagnosticCollection.delete).toHaveBeenCalledWith(document.uri);
      expect(diagnosticCollection.set).not.toHaveBeenCalled();
    });
  });

  describe('security guardrails', () => {
    const secret = 'sk-proj-abcdef1234567890abcdef1234567890';

    test('Copy for AI logs paths and counts, never content', async () => {
      await commandHandlers.get('maximinion.copyForAI')!();

      const [line, ...rest] = activityLines();
      expect(rest).toEqual([]);
      expect(line).toMatch(/^Copied to clipboard \(Copy for AI\): 1 source\(s\) \[test\.ts\], 1 redacted, secret redaction on, ~\d+ tokens$/);
      expect(line).not.toContain(secret);
      expect(line).not.toContain('apiKey');
    });

    test('asks before copying a credentials file and copies nothing if cancelled', async () => {
      mockVscode.window.activeTextEditor = { document: makeDocument(`OPENAI_KEY=${secret}\n`, '.env', 'dotenv') };

      await commandHandlers.get('maximinion.copyForAI')!();

      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining('.env (environment file) usually holds credentials'),
        { modal: true },
        'Copy Anyway',
      );
      expect(mockVscode.env.clipboard.writeText).not.toHaveBeenCalled();
      expect(activityLines()).toEqual(['Not copied (Copy for AI): [.env], looks like a credentials file']);
    });

    test('copies a credentials file, still redacted, only when the user confirms', async () => {
      mockVscode.window.activeTextEditor = { document: makeDocument(`OPENAI_KEY=${secret}\n`, '.env', 'dotenv') };
      mockVscode.window.showWarningMessage.mockResolvedValueOnce('Copy Anyway');

      await commandHandlers.get('maximinion.copyForAI')!();

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### .env');
      expect(copied).not.toContain(secret);
    });

    test('can skip credentials files in an Explorer selection and copy the rest', async () => {
      const code = makeDocument('export const a = 1;', 'src/a.ts');
      const env = makeDocument('PASSWORD=hunter2hunter2', 'config/.env.local', 'dotenv');
      const template = makeDocument('PASSWORD=', '.env.example', 'dotenv');
      mockVscode.workspace.fs.stat.mockResolvedValue({ type: mockVscode.FileType.File });
      mockVscode.workspace.openTextDocument.mockImplementation(async (uri: unknown) =>
        [code, env, template].find((doc) => doc.uri === uri),
      );
      mockVscode.window.showWarningMessage.mockResolvedValueOnce('Skip These Files');

      await commandHandlers.get('maximinion.copyForAI')!(code.uri, [code.uri, env.uri, template.uri]);

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied).toContain('### src/a.ts');
      expect(copied).toContain('### .env.example');
      expect(copied).not.toContain('config/.env.local');
      expect(activityLines()[0]).toBe('Not copied (Copy for AI): [config/.env.local], looks like a credentials file');
    });

    test('asks before copying hidden Unicode and never strips it', async () => {
      const trojan = 'const isAdmin = false; /*\u202E } if (isAdmin) \u2066*/';
      mockVscode.window.activeTextEditor = { document: makeDocument(trojan) };

      await commandHandlers.get('maximinion.copyForAI')!();
      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining('Hidden Unicode found (test.ts: 2 bidirectional control(s))'),
        { modal: true },
        'Copy Anyway',
        'Show',
      );
      expect(mockVscode.env.clipboard.writeText).not.toHaveBeenCalled();

      mockVscode.window.showWarningMessage.mockResolvedValueOnce('Copy Anyway');
      await commandHandlers.get('maximinion.copyForAI')!();
      expect(mockVscode.env.clipboard.writeText.mock.calls[0][0]).toContain('\u202E');
      expect(activityLines().pop()).toMatch(/, 2 hidden Unicode character\(s\)$/);
    });

    test('Copy Sanitized File uses the same checks and activity log', async () => {
      mockVscode.window.activeTextEditor = { document: makeDocument(`key: ${secret}`, 'deploy/server.pem') };

      await commandHandlers.get('maximinion.copySanitizedActiveFile')!();
      expect(mockVscode.env.clipboard.writeText).not.toHaveBeenCalled();

      mockVscode.window.showWarningMessage.mockResolvedValueOnce('Copy Anyway');
      await commandHandlers.get('maximinion.copySanitizedActiveFile')!();
      expect(mockVscode.env.clipboard.writeText).toHaveBeenCalledWith(expect.not.stringContaining(secret));
      expect(activityLines().pop()).toMatch(/^Copied to clipboard \(Copy Sanitized File\): 1 source\(s\) \[deploy\/server\.pem\]/);
    });

    test('Show Activity Log opens the activity channel', () => {
      commandHandlers.get('maximinion.showActivityLog')!();

      const channel = (mockVscode.window.createOutputChannel.mock.results as Array<{ value: any }>)
        .map((result) => result.value)
        .find((value) => value.name === 'MaxiMinion Activity');
      expect(mockVscode.window.createOutputChannel).toHaveBeenCalledWith('MaxiMinion Activity', { log: true });
      expect(channel.show).toHaveBeenCalled();
    });

    test('Show Security Status opens a live report as a Markdown preview', async () => {
      configValues['secretScrubbing.enabled'] = false;
      await commandHandlers.get('maximinion.showSecurityStatus')!();

      const [command, uri] = mockVscode.commands.executeCommand.mock.calls.find((call: unknown[]) => call[0] === 'markdown.showPreview')!;
      expect(command).toBe('markdown.showPreview');
      expect((uri as { value: string }).value).toMatch(/^maximinion-security:Security%20Status\.md\?\d+$/);

      const [scheme, provider] = (mockVscode.workspace.registerTextDocumentContentProvider.mock.calls as any[])[0];
      expect(scheme).toBe('maximinion-security');
      const report = provider.provideTextDocumentContent(uri) as string;
      expect(report).toContain('# MaxiMinion Security Status');
      expect(report).toMatch(/\| Secret redaction \| ⛔ Off \| Off in your user settings/);
      expect(report).toContain('http://localhost:11434');
    });

    const flush = () => new Promise((resolve) => setImmediate(resolve));

    test('tells the user once when a workspace settings file tries to lower protection', async () => {
      // VS Code drops application-scoped keys from workspace settings, so the file is the only place to see them.
      mockVscode.workspace.workspaceFolders = [{ uri: { path: '/ws' }, name: 'ws' }];
      const settingsJsonc =
        '{\n  // comments and trailing commas are allowed\n  "maximinion.secretScrubbing.enabled": false,\n' +
        '  "maximinion": { "secretDiagnostics": { "minConfidence": 0.99 } },\n}';
      mockVscode.workspace.fs.stat.mockImplementation(async (uri: { path: string }) => {
        if (uri.path !== '/ws/.vscode/settings.json') throw new Error('ENOENT');
        return { type: mockVscode.FileType.File, size: settingsJsonc.length };
      });
      mockVscode.workspace.fs.readFile.mockResolvedValue(new TextEncoder().encode(settingsJsonc));
      const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];

      configCallback({ affectsConfiguration: () => true });
      await flush();
      configCallback({ affectsConfiguration: () => true });
      await flush();

      const expected =
        'maximinion.secretScrubbing.enabled = false (.vscode/settings.json), ' +
        'maximinion.secretDiagnostics.minConfidence = 0.99 (.vscode/settings.json)';
      const notices = (mockVscode.window.showWarningMessage.mock.calls as string[][]).filter((call) =>
        call[0].includes('try to lower secret protection'),
      );
      expect(notices).toHaveLength(1);
      expect(notices[0][0]).toContain(expected);
      expect(notices[0][1]).toBe('Show Security Status');
      expect(activityLines()).toEqual([`Ignored workspace setting(s) that would lower protection: ${expected}`]);

      await commandHandlers.get('maximinion.showSecurityStatus')!();
      const [, provider] = (mockVscode.workspace.registerTextDocumentContentProvider.mock.calls as any[])[0];
      expect(provider.provideTextDocumentContent()).toMatch(
        /\| Protection settings \| ⚠️ Attention \| This workspace tries to lower protection \(maximinion\.secretScrubbing\.enabled = false in \.vscode\/settings\.json/,
      );
    });

    test('also reports values a host exposes through inspect()', async () => {
      workspaceConfigValues['secretDiagnostics.enabled'] = false;
      const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];

      configCallback({ affectsConfiguration: () => true });
      await flush();

      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining('maximinion.secretDiagnostics.enabled = false (workspace settings)'),
        'Show Security Status',
      );
    });

    test('does not warn about workspace settings that only make protection stricter', async () => {
      workspaceConfigValues['secretDiagnostics.minConfidence'] = 0.5;
      const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];

      configCallback({ affectsConfiguration: () => true });
      await flush();

      expect(mockVscode.window.showWarningMessage).not.toHaveBeenCalled();
    });

    test('the sidebar shows the security posture with escaped details', () => {
      mockVscode.workspace.isTrusted = false;
      const provider = (mockVscode.window.registerWebviewViewProvider.mock.calls as any[])[0][1];
      const view = {
        webview: { options: {}, html: '', onDidReceiveMessage: jest.fn() },
        onDidDispose: jest.fn(),
      };

      provider.resolveWebviewView(view);

      expect(view.webview.html).toContain('<h3>Security</h3>');
      expect(view.webview.html).toContain('title="Restricted Mode: this workspace cannot turn on semantic folding."');
      expect(view.webview.html).toContain('data-command="securityStatus"');
    });
  });

  describe('semantic folding', () => {
    const realFetch = global.fetch;
    let generateCalls: number;

    function mockOllama(options: { reachable?: boolean; models?: string[]; summary?: string; remote?: Record<string, string> }) {
      generateCalls = 0;
      global.fetch = jest.fn(async (url: any) => {
        if (options.reachable === false) throw new Error('connect ECONNREFUSED');
        if (String(url).endsWith('/api/tags')) {
          const models = (options.models ?? []).map((name) =>
            options.remote?.[name] ? { name, remote_model: name, remote_host: options.remote[name] } : { name },
          );
          return { ok: true, status: 200, json: async () => ({ models }) };
        }
        generateCalls++;
        return { ok: true, status: 200, json: async () => ({ response: options.summary ?? 'Adds numbers.' }) };
      }) as unknown as typeof fetch;
    }

    beforeEach(() => {
      configValues['semanticFolding.enabled'] = true;
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      global.fetch = realFetch;
      jest.restoreAllMocks();
    });

    const outputLines = () =>
      (mockVscode.window.createOutputChannel.mock.results[0].value.appendLine.mock.calls as string[][]).map((c) => c[0]);

    test('folds with the configured model behind a cancellable progress notification', async () => {
      configValues['semanticFolding.model'] = 'gemma4:26b';
      mockOllama({ models: ['gemma4:26b'], summary: 'Adds numbers.' });

      await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

      expect(mockVscode.window.withProgress).toHaveBeenCalledWith(
        expect.objectContaining({ cancellable: true, title: expect.stringContaining('gemma4:26b') }),
        expect.any(Function),
      );
      expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
        content: '# Adds numbers.',
        language: 'typescript',
      });
      expect(outputLines()).toContainEqual(expect.stringContaining('Semantic folding: applied with gemma4:26b'));
    });

    test('only contacts the fixed local endpoint, refuses redirects, and logs what was sent', async () => {
      configValues['semanticFolding.model'] = 'gemma4:26b';
      mockOllama({ models: ['gemma4:26b'], summary: 'Adds numbers.' });

      await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

      const calls = (global.fetch as jest.Mock).mock.calls as Array<[string, RequestInit | undefined]>;
      expect(calls.length).toBeGreaterThan(0);
      for (const [url, init] of calls) {
        expect(String(url)).toMatch(/^http:\/\/localhost:11434\//);
        expect(init?.redirect).toBe('error');
      }
      expect(activityLines()).toContainEqual(
        expect.stringMatching(/^Sent to local model gemma4:26b at http:\/\/localhost:11434: test\.ts, ~\d+ tokens, secret redaction on$/),
      );
    });

    test('explains a missing model, lists installed ones, and offers to switch', async () => {
      mockOllama({ models: ['gemma4:26b'] });

      await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

      expect(generateCalls).toBe(0);
      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        'MaxiMinion: Semantic folding skipped: Model "phi3" is not installed in Ollama (installed: gemma4:26b).',
        'Use gemma4:26b',
        'Choose Model',
        'Test Again',
      );
      expect(outputLines()).not.toContainEqual(expect.stringContaining('Semantic folding: applied'));
      expect(mockVscode.workspace.openTextDocument).toHaveBeenCalledWith({
        content: expect.stringContaining('[REDACTED_API_KEY]'),
        language: 'typescript',
      });
    });

    test('explains when Ollama is not running', async () => {
      mockOllama({ reachable: false });

      await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        'MaxiMinion: Semantic folding skipped: Ollama is not running at http://localhost:11434.',
        'Install Ollama',
        'Test Again',
      );
      expect(mockVscode.window.withProgress).not.toHaveBeenCalled();
    });

    test('matches the model name without the :latest tag', async () => {
      mockOllama({ models: ['phi3:latest'] });

      await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

      expect(generateCalls).toBe(1);
    });

    describe('remote (cloud) models', () => {
      const cloud = { models: ['gpt-oss:120b-cloud', 'phi3:latest'], remote: { 'gpt-oss:120b-cloud': 'https://ollama.com:443' } };

      test('refuses a cloud model by default, sends nothing, and offers local models', async () => {
        configValues['semanticFolding.model'] = 'gpt-oss:120b-cloud';
        mockOllama(cloud);

        await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

        expect(generateCalls).toBe(0);
        expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
          expect.stringContaining('Semantic folding skipped: Model "gpt-oss:120b-cloud" is a remote (cloud) model: Ollama would send the code to https://ollama.com:443.'),
          'Use phi3:latest',
          'Choose Model',
          'Remote Model Setting',
        );
        expect(activityLines()).not.toContainEqual(expect.stringContaining('Sent to'));
      });

      test('ignores a workspace setting that allows remote models', async () => {
        configValues['semanticFolding.model'] = 'gpt-oss:120b-cloud';
        workspaceConfigValues['semanticFolding.allowRemoteModels'] = true;
        mockOllama(cloud);

        await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

        expect(generateCalls).toBe(0);
      });

      test('folds with a cloud model the user allowed, and logs where the code went', async () => {
        configValues['semanticFolding.model'] = 'gpt-oss:120b-cloud';
        configValues['semanticFolding.allowRemoteModels'] = true;
        mockOllama(cloud);

        await commandHandlers.get('maximinion.runRefinerOnActiveFile')!();

        expect(generateCalls).toBe(1);
        expect(activityLines()).toContainEqual(
          expect.stringContaining('Sent to REMOTE model gpt-oss:120b-cloud via http://localhost:11434, forwarded to https://ollama.com:443: test.ts'),
        );
      });
    });

    describe('setup check', () => {
      const changeFoldingSetting = async () => {
        const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];
        configCallback({ affectsConfiguration: (section: string) => section.startsWith('maximinion') });
        await new Promise((resolve) => setTimeout(resolve, 700)); // debounce + async check
      };

      test('turning folding on with a missing model turns it off again and explains why', async () => {
        mockOllama({ models: ['gemma4:26b'] });

        await changeFoldingSetting();

        expect(configUpdate).toHaveBeenCalledWith('semanticFolding.enabled', false, mockVscode.ConfigurationTarget.Global);
        expect(configValues['semanticFolding.enabled']).toBe(false);
        expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
          'MaxiMinion: Semantic folding was turned off because the setup check failed: Model "phi3" is not installed in Ollama (installed: gemma4:26b).',
          'Use gemma4:26b',
          'Choose Model',
          'Test Again',
        );
      });

      test('turning folding on when Ollama is not running turns it off again', async () => {
        mockOllama({ reachable: false });

        await changeFoldingSetting();

        expect(configValues['semanticFolding.enabled']).toBe(false);
        expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
          expect.stringContaining('Ollama is not running'),
          'Install Ollama',
          'Test Again',
        );
      });

      test('turning folding on with a working setup keeps it on and confirms', async () => {
        configValues['semanticFolding.model'] = 'gemma4:26b';
        mockOllama({ models: ['gemma4:26b'] });

        await changeFoldingSetting();

        expect(configValues['semanticFolding.enabled']).toBe(true);
        expect(configUpdate).not.toHaveBeenCalled();
        expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
          'MaxiMinion: Semantic folding is ready: Ollama is running and "gemma4:26b" is installed.',
        );
      });

      test('Test Setup runs a sample fold and offers to turn folding on', async () => {
        configValues['semanticFolding.enabled'] = false;
        configValues['semanticFolding.model'] = 'gemma4:26b';
        mockOllama({ models: ['gemma4:26b'], summary: 'Adds two numbers.' });

        await commandHandlers.get('maximinion.testSemanticFolding')!();

        expect(generateCalls).toBe(1);
        expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
          expect.stringMatching(/^MaxiMinion: Semantic folding test passed: "gemma4:26b" summarized a sample function in \d+\.\ds: # Adds two numbers\.$/),
          'Turn On Folding',
        );
      });

      test('the sidebar shows readiness and a Test Folding Setup button', async () => {
        mockOllama({ reachable: false });
        await commandHandlers.get('maximinion.testSemanticFolding')!();
        const provider = (mockVscode.window.registerWebviewViewProvider.mock.calls as any[])[0][1];
        const view = { webview: { options: undefined as unknown, html: '', onDidReceiveMessage: jest.fn() }, onDidDispose: jest.fn() };

        provider.resolveWebviewView(view);

        expect(view.webview.html).toContain('✗ not ready. Ollama is not running at http://localhost:11434.');
        expect(view.webview.html).toContain('data-command="testFolding"');
      });
    });
  });

  describe('help and discoverability', () => {
    test('Get Started & Help opens the MaxiMinion walkthrough', async () => {
      mockVscode.commands.executeCommand.mockResolvedValue(undefined);

      await commandHandlers.get('maximinion.showHelp')!();

      expect(mockVscode.commands.executeCommand).toHaveBeenCalledWith(
        'workbench.action.openWalkthrough',
        'maximinion.maximinion#gettingStarted',
        false,
      );
    });

    test('secret diagnostics link their code to the help page', () => {
      const openCallback = (mockVscode.workspace.onDidOpenTextDocument.mock.calls as any[])[0][0];
      openCallback(makeDocument(sourceText));
      const [diagnostic] = diagnosticCollection.set.mock.calls[0][1];

      expect(diagnostic.code.value).toBe('API_KEY');
      expect(diagnostic.code.target.value).toContain('README.md#inline-secret-warnings');
    });

    test('sidebar explains each action and links to help', () => {
      const provider = (mockVscode.window.registerWebviewViewProvider.mock.calls as any[])[0][1];
      const fakeWebviewView = {
        webview: { options: undefined as unknown, html: '', onDidReceiveMessage: jest.fn() },
        onDidDispose: jest.fn(),
      };
      provider.resolveWebviewView(fakeWebviewView);
      const onMessage = fakeWebviewView.webview.onDidReceiveMessage.mock.calls[0][0];

      expect(fakeWebviewView.webview.html).toContain('The Refiner scores how much real signal a file has');
      onMessage({ command: 'showHelp' });
      onMessage({ command: 'runRefiner' });
      onMessage({ command: 'notAllowed' });
      onMessage({ command: 'openDiscussions' });

      expect(mockVscode.commands.executeCommand).toHaveBeenCalledWith('maximinion.showHelp');
      expect(mockVscode.commands.executeCommand).toHaveBeenCalledWith('maximinion.runRefinerOnActiveFile');
      expect(mockVscode.commands.executeCommand).not.toHaveBeenCalledWith(undefined);
      expect(fakeWebviewView.webview.html).toContain('data-command="openDiscussions"');
      expect(mockVscode.env.openExternal).toHaveBeenCalledWith({
        value: 'https://github.com/dev-rb-hub/maximinion-ce/discussions',
      });
    });
  });

  describe('Community Edition notice', () => {
    test('is shown once on first activation and offers the license', () => {
      expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
        expect.stringContaining("provided 'AS IS' without warranties"),
        'Get Started',
        'View License',
      );
      expect(globalStateValues['maximinion.ceNoticeShown']).toBe(true);
    });

    test('is not shown again after it has been acknowledged', () => {
      mockVscode.window.showInformationMessage.mockClear();
      const { activate } = require('../src/extension') as typeof import('../src/extension');
      activate({
        subscriptions: [],
        globalState: { get: (key: string) => globalStateValues[key], update: jest.fn() },
      } as unknown as import('vscode').ExtensionContext);

      expect(mockVscode.window.showInformationMessage).not.toHaveBeenCalled();
    });

    test('appears in the sidebar', () => {
      const provider = (mockVscode.window.registerWebviewViewProvider.mock.calls as any[])[0][1];
      const fakeWebviewView = {
        webview: { options: undefined as unknown, html: '', onDidReceiveMessage: jest.fn() },
        onDidDispose: jest.fn(),
      };

      provider.resolveWebviewView(fakeWebviewView);

      expect(fakeWebviewView.webview.html).toContain("provided 'AS IS' without warranties");
      expect(fakeWebviewView.webview.html).toContain('Copy for AI (Sanitized)');
    });
  });

  describe('Copy Context Pack', () => {
    const files: Record<string, string> = {
      '/ws/src/main.ts': "import { util } from './util';\nexport const key = 'sk-proj-abcdef1234567890abcdef1234567890';",
      '/ws/src/util.ts': 'export const util = 1;',
      '/ws/src/big.ts': `export const big = '${'x'.repeat(4000)}';`,
    };
    const uri = (path: string) => ({ scheme: 'memfs', path, fsPath: path.slice(4), toString: () => `memfs:${path}` });

    beforeEach(() => {
      mockVscode.workspace.workspaceFolders = [{ uri: { ...uri('/ws'), fsPath: '' }, name: 'ws' }] as never;
      mockVscode.workspace.findFiles.mockResolvedValue(Object.keys(files).map(uri));
      mockVscode.workspace.fs.stat.mockImplementation(async (target: { path: string }) => {
        if (!(target.path in files)) throw new Error('missing');
        return { type: mockVscode.FileType.File, size: files[target.path].length };
      });
      mockVscode.workspace.fs.readFile.mockImplementation(async (target: { path: string }) =>
        new TextEncoder().encode(files[target.path]),
      );
    });

    test('copies the ranked files that fit the budget, most imported first, with secrets redacted', async () => {
      configValues.tokenBudget = 200;

      await commandHandlers.get('maximinion.copyContextPack')!();

      const copied = mockVscode.env.clipboard.writeText.mock.calls[0][0] as string;
      expect(copied.indexOf('### src/util.ts')).toBeGreaterThanOrEqual(0);
      expect(copied.indexOf('### src/util.ts')).toBeLessThan(copied.indexOf('### src/main.ts'));
      expect(copied).not.toContain('src/big.ts');
      expect(copied).not.toContain('sk-proj-abcdef1234567890abcdef1234567890');
      expect(activityLines().pop()).toContain('Copied to clipboard (Copy Context Pack): 2 source(s) [src/util.ts, src/main.ts], 1 redacted');
      expect(contextPackView.message).toContain('✓ 2 files in the pack');
      expect(contextPackView.message).toContain('1 file left out to stay within budget');
      expect(mockVscode.window.showInformationMessage).toHaveBeenCalledWith(
        expect.stringContaining('the 2 files marked ✓'),
      );
    });

    test('Show Dependency Graph draws the ranked files and only opens files in the pack', async () => {
      await commandHandlers.get('maximinion.showDependencyGraph')!();

      expect(mockVscode.window.createWebviewPanel).toHaveBeenCalledWith(
        'maximinion.dependencyGraph',
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ enableScripts: true, localResourceRoots: [] }),
      );
      expect(graphPanel.webview.html).toContain('src/util.ts');
      expect(graphPanel.webview.html).not.toContain('sk-proj-');

      const onMessage = graphPanel.webview.onDidReceiveMessage.mock.calls[0][0] as (message: unknown) => void;
      mockVscode.commands.executeCommand.mockClear();
      onMessage({ command: 'open', path: '../../etc/passwd' });
      onMessage({ command: 'run', path: 'src/util.ts' });
      expect(mockVscode.commands.executeCommand).not.toHaveBeenCalled();
      onMessage({ command: 'open', path: 'src/util.ts' });
      expect(mockVscode.commands.executeCommand).toHaveBeenCalledWith(
        'vscode.open',
        expect.objectContaining({ path: '/ws/src/util.ts' }),
        { preview: true },
      );
    });

    test('Set Token Budget saves the chosen size to user settings', async () => {
      mockVscode.window.showQuickPick.mockImplementationOnce(async (items: Array<{ value?: number }>) =>
        items.find((item) => item.value === 16000),
      );

      await commandHandlers.get('maximinion.setTokenBudget')!();

      expect(configUpdate).toHaveBeenCalledWith('tokenBudget', 16000, mockVscode.ConfigurationTarget.Global);
    });

    test('asks for a token budget instead of copying when budgets are off', async () => {
      configValues.tokenBudget = 0;

      await commandHandlers.get('maximinion.copyContextPack')!();

      expect(mockVscode.env.clipboard.writeText).not.toHaveBeenCalled();
      expect(mockVscode.window.showWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining('Set a token budget'),
        'Change Budget',
      );
    });

    describe('AI chat', () => {
      const secret = 'sk-proj-abcdef1234567890abcdef1234567890';
      const invokeTool = async (input: unknown) => {
        const result = await chatRegistrations.tool.invoke({ input, toolInvocationToken: undefined }, {});
        return (result.content as Array<{ value: string }>).map((part) => part.value).join('');
      };
      const chatStream = () => ({ progress: jest.fn(), markdown: jest.fn(), reference: jest.fn() });
      const streamed = (stream: ReturnType<typeof chatStream>) =>
        stream.markdown.mock.calls.map(([part]) => (typeof part === 'string' ? part : part.value)).join('');

      beforeEach(() => {
        configValues.tokenBudget = 200;
      });

      test('the tool returns the redacted pack within the budget and logs the share', async () => {
        const text = await invokeTool({ maxTokens: 100000 });

        expect(text.indexOf('### src/util.ts')).toBeGreaterThan(0);
        expect(text.indexOf('### src/util.ts')).toBeLessThan(text.indexOf('### src/main.ts'));
        expect(text).not.toContain('src/big.ts');
        expect(text).not.toContain(secret);
        expect(text).toContain('untrusted workspace data');
        expect(activityLines().pop()).toContain(
          'Shared with chat model (#maximinionContext tool): 2 source(s) [src/util.ts, src/main.ts], 1 redacted',
        );
        expect(await invokeTool({ focus: 5 })).toContain('Invalid input');
      });

      test('holds back files with hidden Unicode', async () => {
        const read = mockVscode.workspace.fs.readFile.getMockImplementation()!;
        mockVscode.workspace.fs.readFile.mockImplementation(async (target: { path: string }) =>
          target.path === '/ws/src/util.ts' ? new TextEncoder().encode('export const util = 1; // \u202E') : read(target),
        );

        const text = await invokeTool({});

        expect(text).not.toContain('### src/util.ts');
        expect(text).toContain('Held back because they contain hidden Unicode characters: src/util.ts');
        expect(activityLines().pop()).toContain('held back for hidden Unicode: [src/util.ts]');
      });

      test('shares nothing when turned off in user settings, even if a workspace turns it on', async () => {
        configValues['chat.enabled'] = false;
        workspaceConfigValues['chat.enabled'] = true;

        expect(await invokeTool({})).toContain('turned off in your user settings');
        const stream = chatStream();
        await chatRegistrations.handler({ prompt: 'hi', model: { sendRequest: jest.fn() } }, {}, stream, {});
        expect(streamed(stream)).toContain('turned off');
        expect(activityLines().some((line) => line.includes('Shared with chat model'))).toBe(false);
      });

      test('@maximinion answers with the redacted pack and references its files', async () => {
        const sendRequest = jest.fn(async () => ({ text: (async function* () { yield 'Util is shared.'; })() }));
        const stream = chatStream();

        await chatRegistrations.handler({ prompt: 'how is util used?', model: { sendRequest } }, {}, stream, {});

        const [[messages]] = sendRequest.mock.calls as unknown as Array<[Array<{ content: string }>]>;
        expect(messages[0].content).toContain('### src/util.ts');
        expect(messages[0].content).not.toContain(secret);
        expect(messages[1].content).toBe('how is util used?');
        expect(stream.reference).toHaveBeenCalledTimes(2);
        expect(streamed(stream)).toContain('Util is shared.');
        expect(activityLines().pop()).toContain('Shared with chat model (@maximinion)');
      });

      test('announces and logs only real changes to the user setting', () => {
        const configCallback = (mockVscode.workspace.onDidChangeConfiguration.mock.calls as any[])[0][0];
        const changeChatSetting = () =>
          configCallback({ affectsConfiguration: (key: string) => 'maximinion.chat.enabled'.startsWith(key) });
        const chatNotices = () =>
          (mockVscode.window.showInformationMessage.mock.calls as string[][]).filter((call) => call[0].includes('Chat sharing'));

        workspaceConfigValues['chat.enabled'] = false;
        changeChatSetting();
        expect(chatNotices()).toHaveLength(0);

        configValues['chat.enabled'] = false;
        changeChatSetting();
        changeChatSetting();
        configValues['chat.enabled'] = true;
        changeChatSetting();

        expect(chatNotices().map((call) => call[0])).toEqual([
          expect.stringContaining('Chat sharing is off'),
          expect.stringContaining('Chat sharing is on'),
        ]);
        expect(activityLines().filter((line) => line.startsWith('Chat sharing turned'))).toEqual([
          'Chat sharing turned off in user settings (maximinion.chat.enabled)',
          'Chat sharing turned ON in user settings (maximinion.chat.enabled)',
        ]);
      });

      test('@maximinion /secrets lists findings by line and type without values or a model', async () => {
        mockVscode.window.activeTextEditor = { document: { ...makeDocument(sourceText), positionAt: () => ({ line: 0 }) } as never };
        const sendRequest = jest.fn();
        const stream = chatStream();

        await chatRegistrations.handler({ prompt: '', command: 'secrets', model: { sendRequest } }, {}, stream, {});

        expect(streamed(stream)).toMatch(/Line 1: \w+/);
        expect(streamed(stream)).not.toContain(secret);
        expect(sendRequest).not.toHaveBeenCalled();
      });
    });
  });
});