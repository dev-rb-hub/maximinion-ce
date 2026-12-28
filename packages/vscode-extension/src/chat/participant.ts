import * as vscode from 'vscode';
import { ContextPackProvider } from '../context-pack/provider';
import { ContextPackPlan } from '../context-pack/plan';
import { ActivityLog } from '../guard/activity-log';
import { readForScan } from '../guard/workspace-reader';
import { formatTokens } from '../payload';
import { findSecretRanges } from '../secret-ranges';
import {
  buildChatContext,
  ChatContext,
  ChatFile,
  describeChatContext,
  effectiveBudget,
  focusPack,
  renderForModel,
  validateToolInput,
} from './context';

export const CHAT_PARTICIPANT_ID = 'maximinion.chat';
export const CONTEXT_TOOL_NAME = 'maximinion_contextPack';
const MAX_SECRET_SCAN_CHARS = 500_000;

export interface ChatSettings {
  /** `maximinion.chat.enabled`, from user settings only. */
  enabled: boolean;
  budget: number;
  scrubSecrets: boolean;
  compactWhitespace: boolean;
  minConfidence: number;
}

export interface ChatDeps {
  pack: ContextPackProvider;
  activityLog: ActivityLog;
  /** Read on every request, so setting changes apply immediately. */
  settings(): ChatSettings;
}

type PreparedPack =
  | { ok: true; plan: ContextPackPlan; context: ChatContext; uris: vscode.Uri[]; scrubSecrets: boolean }
  | { ok: false; message: string };

export const CHAT_DISABLED_MESSAGE =
  'MaxiMinion chat sharing is turned off in your user settings (maximinion.chat.enabled). Nothing was shared.';

/** True when this editor has the chat APIs MaxiMinion uses. */
export function chatAvailable(): boolean {
  return typeof vscode.lm?.registerTool === 'function' && typeof vscode.chat?.createChatParticipant === 'function';
}

/** Builds the sanitized Context Pack for a chat request. Reads files only through `readForScan()`. */
async function preparePack(deps: ChatDeps, focus: string, requestedTokens?: number): Promise<PreparedPack> {
  const settings = deps.settings();
  if (!settings.enabled) return { ok: false, message: CHAT_DISABLED_MESSAGE };
  const budget = effectiveBudget(settings.budget, requestedTokens);
  if (budget <= 0) {
    return {
      ok: false,
      message: 'The token budget is off, so there is no Context Pack to share. Run "MaxiMinion: Set Token Budget" to choose one.',
    };
  }
  const snapshot = await deps.pack.snapshot();
  if (!snapshot) return { ok: false, message: 'Could not build the Context Pack. See the Context Pack view in the MaxiMinion sidebar.' };
  if (snapshot.plan.entries.length === 0) {
    return { ok: false, message: 'No workspace files to pack. Open a folder, or check the maximinion.contextPack.include setting.' };
  }

  const plan = focusPack(snapshot.plan, focus, budget);
  const files: ChatFile[] = [];
  const uris = new Map<string, vscode.Uri>();
  // Files are read again, through the same gate, so the model sees what is on disk now.
  for (const entry of plan.entries.filter((candidate) => candidate.included)) {
    const uri = snapshot.uriFor(entry);
    const result = uri ? await readForScan(uri) : undefined;
    if (!uri || !result?.ok) continue;
    files.push({ path: entry.path, text: result.text });
    uris.set(entry.path, uri);
  }
  if (files.length === 0) {
    return {
      ok: false,
      message:
        plan.includedCount === 0
          ? `No ranked file fits the ~${formatTokens(budget)}-token budget. Raise it with "MaxiMinion: Set Token Budget".`
          : 'The Context Pack files could not be read. Refresh the Context Pack and try again.',
    };
  }
  const context = buildChatContext(files, settings);
  return {
    ok: true,
    plan,
    context,
    uris: context.included.map((path) => uris.get(path)!),
    scrubSecrets: settings.scrubSecrets,
  };
}

function record(deps: ChatDeps, via: string, pack: Extract<PreparedPack, { ok: true }>): void {
  deps.activityLog.record({
    kind: 'chat',
    via,
    sources: pack.context.included,
    redacted: pack.context.redacted,
    scrubbing: pack.scrubSecrets,
    tokens: pack.context.tokens,
    withheld: pack.context.withheld.map((file) => file.path),
  });
}

function text(value: string): vscode.MarkdownString {
  return new vscode.MarkdownString().appendText(value);
}

/** `#maximinionContext`: a read-only tool that returns the sanitized Context Pack to the chat model. */
export class ContextPackTool implements vscode.LanguageModelTool<unknown> {
  constructor(private readonly deps: ChatDeps) {}

  public prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<unknown>,
  ): vscode.PreparedToolInvocation {
    const input = validateToolInput(options.input);
    const { budget, scrubSecrets } = this.deps.settings();
    const message = new vscode.MarkdownString().appendText(
      `Shares your most important workspace files, up to ~${formatTokens(budget)} tokens, with the chat model. ` +
        (scrubSecrets ? 'Likely secrets are redacted. ' : 'Secret redaction is OFF in your settings. ') +
        'Credential files are never read, and files with hidden Unicode are held back.',
    );
    if (!('error' in input) && input.focus) message.appendMarkdown('\n\n').appendText(`Focus: ${input.focus}`);
    return {
      invocationMessage: 'Building the sanitized MaxiMinion Context Pack',
      confirmationMessages: { title: 'Share the MaxiMinion Context Pack?', message },
    };
  }

  public async invoke(
    options: vscode.LanguageModelToolInvocationOptions<unknown>,
  ): Promise<vscode.LanguageModelToolResult> {
    const result = (value: string) => new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(value)]);
    const input = validateToolInput(options.input);
    if ('error' in input) return result(`Invalid input: ${input.error}`);
    const pack = await preparePack(this.deps, input.focus, input.maxTokens);
    if (!pack.ok) return result(pack.message);
    record(this.deps, '#maximinionContext tool', pack);
    return result(renderForModel(pack.context, pack.plan, pack.scrubSecrets));
  }
}

/** `@maximinion`: answers with the sanitized Context Pack, and reports secrets and import cycles locally. */
export function createChatHandler(deps: ChatDeps): vscode.ChatRequestHandler {
  return async (request, _context, stream, token) => {
    if (!deps.settings().enabled) {
      stream.markdown(CHAT_DISABLED_MESSAGE);
      return {};
    }
    if (request.command === 'secrets') return reportSecrets(deps, stream);
    if (request.command === 'cycles') return reportCycles(deps, stream);

    stream.progress('Building the sanitized Context Pack...');
    const pack = await preparePack(deps, request.prompt);
    if (!pack.ok) {
      stream.markdown(text(pack.message));
      return {};
    }
    stream.markdown(text(`Context Pack: ${describeChatContext(pack.context, pack.plan, pack.scrubSecrets)}.`));
    stream.markdown('\n\n');
    pack.uris.forEach((uri) => stream.reference(uri));

    if (!request.prompt.trim()) {
      stream.markdown(
        text(
          `Files, most important first: ${pack.context.included.join(', ')}. ` +
            'Nothing was sent to a model. Ask a question after @maximinion to get an answer using these files.',
        ),
      );
      return {};
    }

    record(deps, '@maximinion', pack);
    try {
      const response = await request.model.sendRequest(
        [
          vscode.LanguageModelChatMessage.User(renderForModel(pack.context, pack.plan, pack.scrubSecrets)),
          vscode.LanguageModelChatMessage.User(request.prompt),
        ],
        {},
        token,
      );
      for await (const fragment of response.text) stream.markdown(fragment);
    } catch (error) {
      stream.markdown(text(`The chat model could not answer: ${error instanceof Error ? error.message : String(error)}`));
    }
    return {};
  };
}

function reportSecrets(deps: ChatDeps, stream: vscode.ChatResponseStream): vscode.ChatResult {
  const document = vscode.window.activeTextEditor?.document;
  if (!document) {
    stream.markdown('Open a file to check it for likely secrets.');
    return {};
  }
  const name = vscode.workspace.asRelativePath(document.uri, false);
  const content = document.getText();
  if (content.length > MAX_SECRET_SCAN_CHARS) {
    stream.markdown(text(`${name} is too large to check here.`));
    return {};
  }
  const ranges = findSecretRanges(content, deps.settings().minConfidence);
  if (ranges.length === 0) {
    stream.markdown(text(`No likely secrets found in ${name}. Detection is pattern-based, so review before sharing.`));
    return {};
  }
  const lines = ranges.map((range) => `- Line ${document.positionAt(range.start).line + 1}: ${range.type}`);
  stream.markdown(
    text(`${ranges.length} likely secret(s) in ${name} (values not shown; checked on this machine, nothing sent to a model):`),
  );
  stream.markdown(`\n\n${lines.join('\n')}\n\n`);
  stream.markdown('Use the **MaxiMinion: Redact** quick fix in the Problems panel, or Copy for AI, which redacts them.');
  return {};
}

async function reportCycles(deps: ChatDeps, stream: vscode.ChatResponseStream): Promise<vscode.ChatResult> {
  const snapshot = await deps.pack.snapshot();
  if (!snapshot) {
    stream.markdown('Could not build the Context Pack. See the Context Pack view in the MaxiMinion sidebar.');
    return {};
  }
  const { cycles } = snapshot.plan;
  if (cycles.length === 0) {
    stream.markdown(text(`No import cycles among ${snapshot.plan.entries.length} ranked files.`));
    return {};
  }
  stream.markdown(text(`${cycles.length} import cycle(s), groups of files that import each other (checked on this machine):`));
  stream.markdown('\n\n');
  for (const group of cycles) {
    stream.markdown('- ');
    stream.markdown(text(group.join(', ')));
    stream.markdown('\n');
  }
  stream.markdown('\nRun **MaxiMinion: Show Dependency Graph** to see them.');
  return {};
}

/** Registers the chat participant and tool when the host supports them. */
export function registerChat(context: vscode.ExtensionContext, deps: ChatDeps): void {
  if (!chatAvailable()) return;
  context.subscriptions.push(vscode.lm.registerTool(CONTEXT_TOOL_NAME, new ContextPackTool(deps)));
  const participant = vscode.chat.createChatParticipant(CHAT_PARTICIPANT_ID, createChatHandler(deps));
  if (context.extensionUri) participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icon.png');
  context.subscriptions.push(participant);
}
