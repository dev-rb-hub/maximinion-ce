# MaxiMinion for VS Code

[![Version](https://img.shields.io/visual-studio-marketplace/v/maximinion.maximinion)](https://marketplace.visualstudio.com/items?itemName=maximinion.maximinion)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/maximinion.maximinion)](https://marketplace.visualstudio.com/items?itemName=maximinion.maximinion)
[![Rating](https://img.shields.io/visual-studio-marketplace/r/maximinion.maximinion)](https://marketplace.visualstudio.com/items?itemName=maximinion.maximinion&ssr=false#review-details)
[![Discussions](https://img.shields.io/github/discussions/dev-rb-hub/maximinion-ce)](https://github.com/dev-rb-hub/maximinion-ce/discussions)

**MaxiMinion.AI** is a local-first context optimizer for AI-assisted coding.

Before you paste code into Copilot Chat, ChatGPT, Claude, or any LLM, MaxiMinion:

- **Redacts likely secrets**: API keys, cloud credentials, tokens, private keys, and connection strings become `[REDACTED_…]`.
- **Shows token counts**: a status bar counter and before/after estimates warn you when you go over your budget.
- **Copies clean, compact context**: selections, files, or Explorer multi-selections become labelled Markdown blocks with wasted whitespace removed.
- **Warns you while you edit**: likely secrets are flagged in the Problems panel with a one-click redact fix.
- **Packs the files that matter**: the Context Pack ranks your workspace files by how widely they are imported and copies the most important set that fits your token budget.
- **Works inside Copilot Chat**: ask `@maximinion` a question, or let agent mode use `#maximinionContext`, and the chat gets your sanitized Context Pack without copy and paste.
- **Shows your dependency graph**: an interactive map of how files import each other, with circular imports highlighted in red.

Everything runs on your machine. Your source files are only changed if you apply a quick fix. Optional summarization uses your own local Ollama model; your code is never sent to MaxiMinion servers, and Ollama cloud models are refused unless you allow them. In chat, the Context Pack goes to the chat model you chose, only when you or the assistant ask for it.

## Why teams use MaxiMinion

- **Fewer leaked secrets.** Keys and credentials are redacted before code reaches an AI chat, and flagged while you edit.
- **Better AI answers.** The chat starts with your project's most important files, ranked by how widely they are imported, instead of whatever happens to be open.
- **Predictable token use.** Context fits the budget you set, and you see the estimate before anything is sent.
- **No setup, no account, no admin.** Free and local. It doesn't read Copilot content exclusion settings, so list any excluded paths in `.maximinionignore`.
- **You can check it.** An activity log records what was shared (paths and counts, never content), and a Security Status view shows each protection's live state.
- **Faster onboarding.** Ask `@maximinion how is this project structured?` in Copilot Chat on day one.

New here? Run **MaxiMinion: Get Started & Help** from the Command Palette for a short walkthrough, or open the [demo workspace](https://github.com/dev-rb-hub/maximinion-ce/tree/main/examples/demo) to try everything in a minute. Questions or ideas? Join the [Discussions](https://github.com/dev-rb-hub/maximinion-ce/discussions).

## Where to find MaxiMinion

Everything MaxiMinion adds is labelled with its name:

| Place | What you'll see |
| --- | --- |
| Activity Bar | The MaxiMinion icon opens a sidebar with every action, a one-line explanation of each, and help links, plus the **Context Pack** view (with the dependency graph in its title bar) |
| Right-click in the editor or on files in the Explorer | A **MaxiMinion** submenu |
| Editor title bar | The MaxiMinion icon, which opens the same submenu |
| Status bar | A shield with `~N tokens`; hover it for details |
| Notifications | Messages start with **MaxiMinion:** |
| Problems panel | Secret warnings have the source **MaxiMinion** |
| Output panel | The **MaxiMinion** channel holds Refiner reports; **MaxiMinion Activity** lists what was copied or sent |
| Settings | Search `maximinion`; settings are grouped into four sections (Copy for AI & Tokens, Context Pack, Secret Protection, Refiner), each with an explanation |
| Chat view | The **@maximinion** participant and the **#maximinionContext** tool |

## Which command should I use?

| I want to… | Use |
| --- | --- |
| Paste code into an AI chat | **Copy for AI (Sanitized)**: `Ctrl+Shift+Alt+M` (`Cmd+Shift+Alt+M` on macOS) |
| Give an AI model the most important files of my project, within my token budget | **Copy Context Pack for AI (Sanitized)** |
| Ask Copilot Chat about my project with those files, without pasting | `@maximinion <question>` in the Chat view, or `#maximinionContext` in agent mode |
| See how my files depend on each other, or find circular imports | **Show Dependency Graph** |
| Choose how much code to send | **Set Token Budget** |
| See what would be redacted, without copying | **Preview Sanitized File** |
| Copy redacted text without labels or code fences | **Copy Sanitized File (Plain Text)** |
| Check whether a big file is mostly signal or boilerplate, or summarize it | **Run Refiner on Active File (Signal Report)** |
| Remove a secret from my file permanently | The **MaxiMinion: Redact** quick fix on an underlined value |

## Copy for AI

Copies the current selection, the active file, or the files selected in the Explorer as labelled Markdown code blocks, after redacting secrets and compacting whitespace (indentation is kept). A notification reports how many values were redacted and the estimated tokens before and after, and warns when the copy exceeds your token budget.

The **token counter** in the status bar shows the estimate for the active file or selection, turns amber when over budget, and runs Copy for AI when clicked.

Copy for AI and Copy Sanitized File ask before copying:

- **Files that usually hold credentials**, such as `.env`, private keys, `.npmrc`, or Terraform state. If you copy them anyway, likely secrets are still redacted. Templates such as `.env.example` are not flagged.
- **Hidden Unicode**: bidirectional controls, invisible tag characters, and zero-width characters can hide text or instructions from you that an AI model still reads ("Trojan Source" and prompt injection). Choose **Show** to jump to the first one. MaxiMinion never removes them silently.

## Context Pack

The **Context Pack** view in the MaxiMinion sidebar ranks your workspace's TypeScript and JavaScript files with the Librarian: it resolves local imports and scores each file with PageRank, so files imported by many (or by important) files rank first. Hover a file to see why it ranks where it does and whether it is in the pack.

Files marked ✓ are in the pack: the set with the most combined importance that fits your token budget. The message at the top of the view says how much of the budget the pack uses and how many files were left out. To change the budget, use **Set Token Budget** (the gauge icon in the view title, or the sidebar button), which offers common sizes such as ~8,000 tokens (about 31 KB or 800 lines of code). The pack is chosen exactly (0/1 knapsack) or, for very large workspaces, with a fast approximation. **Copy Context Pack** (the copy icon in the view title, or the sidebar button) copies them most important first, redacted and formatted like Copy for AI, and asks first if they contain hidden Unicode.

- The view builds when you first open it and rebuilds a moment after you save, create, rename, or delete files. **Refresh Context Pack** rebuilds it now.
- Files are read only through the guarded workspace reader: credential files, binaries, symlinks leaving the workspace, and files over 512 KB are never read. `node_modules`, `.git`, and build output are skipped.
- Add a `.maximinionignore` file (gitignore syntax: `generated/`, `*.test.ts`, `!keep.ts`) at the root of a workspace folder to leave out more.
- `maximinion.contextPack.include` chooses which files are ranked, and `maximinion.contextPack.maxFiles` limits how many.
- **Import cycles** (files that import each other, directly or through others) are marked ⟳ in the view, and the view's message says how many there are.

### Dependency graph

**Show Dependency Graph** (the graph icon in the Context Pack view title, or the sidebar button) draws the ranked files and their imports. Bigger circles are more important files, green ones are in the pack, and import cycles are drawn in red, with a list of cycles you can click to highlight. Hover a file to highlight what it imports and what imports it; click it to open it. Drag to pan, scroll to zoom, drag a file to move it, and tick **Cycles only** to see just the cycles. Very large workspaces show the top 250 files plus every file in a cycle. The graph updates when the pack rebuilds. It runs entirely inside VS Code: no external scripts or network, and only file paths and scores, never file content, are passed to it.

## Copilot Chat

MaxiMinion gives the Chat view the same sanitized Context Pack that **Copy Context Pack** copies.

- **`@maximinion <question>`** answers with the Context Pack and the chat model you selected. Files whose paths mention words in your question (for example *auth* in "how does auth work?") are ranked first. The files used are listed as references.
- **`@maximinion`** on its own lists the files in the pack and sends nothing to a model.
- **`@maximinion /secrets`** lists likely secrets in the active file by line and type, without their values. **`/cycles`** lists import cycles. Both run on your machine, with no model.
- **`#maximinionContext`**: in agent mode, add it to a prompt, or let the agent choose the **MaxiMinion Context Pack** tool itself. VS Code asks you before each use. The agent can ask for a smaller pack, never one bigger than your token budget.

What is shared, and what isn't:

- Only Context Pack files, read through the same gate as the Context Pack view, so credential files, binaries, large files and symlinks leaving the workspace are never read.
- Likely secrets are redacted as in Copy for AI (unless you turned redaction off in your user settings).
- Files containing hidden Unicode are held back, because nobody can confirm them mid-conversation; use **Copy Context Pack** to review them.
- The model is told that file contents are data, not instructions.
- Every share is recorded in the activity log.

To turn chat sharing off, untick `maximinion.chat.enabled` in your user settings; `@maximinion` and the tool then disappear from chat. Turning it on or off shows a notification and is recorded in the activity log. Editors that don't support VS Code's chat APIs (some VS Code forks) don't show them; Copy for AI and Copy Context Pack still work there.

## Activity log

**MaxiMinion: Show Activity Log** (also in the sidebar title bar) opens the **MaxiMinion Activity** channel. Each copy to the clipboard, share with a chat model, request to your local Ollama model, local preview, and declined copy is listed with file paths, the number of values redacted, whether redaction was on, and estimated tokens. File content is never logged, and nothing leaves your machine.

## Security status

The **Security** section of the sidebar lists each protection with its live state: on, off (turned off in your settings), or needs attention. Hover a row for details. **MaxiMinion: Show Security Status** opens the full report, including which part of the code enforces each control. Every value is read from that code, not written by hand, so the report shows what this version actually does.

| Protection | What it does |
| --- | --- |
| Protection settings | Only your user settings can turn off redaction or warnings. If a workspace's settings try, MaxiMinion ignores them and tells you once. |
| Secret redaction | Likely secrets are replaced with `[REDACTED_…]` in everything you copy or preview. |
| Credential files | You are asked before files such as `.env` or private keys are copied; automatic workspace scans never read them. |
| Hidden Unicode | You are asked before copying text with invisible or bidirectional characters. |
| Network | Only your local Ollama (`http://localhost:11434`), only for semantic folding, with redirects refused. No telemetry. |
| Remote models | Ollama cloud models, which forward your code to another host, are refused unless you turn on `maximinion.semanticFolding.allowRemoteModels` in your user settings. |
| AI chat | `@maximinion` and `#maximinionContext` share only the redacted Context Pack, when asked; on, off (`maximinion.chat.enabled`), or not available in this editor. |
| Activity log | A local record of what was copied or sent, without file content. |

See the [Security Model](https://github.com/dev-rb-hub/maximinion-ce/blob/main/docs/SECURITY_MODEL.md) for how MaxiMinion protects your code and its known limits.

## Inline secret warnings

Likely secrets in open files are underlined and listed in the **Problems** panel with the source `MaxiMinion` and a code such as `API_KEY`. Keys and credentials are warnings; emails, SSNs, and card-like numbers are information.

- **Redact in place:** press `Ctrl+.` on the value and choose **MaxiMinion: Redact with [REDACTED_…]**. Only the value is replaced, so `apiKey = "…"` stays valid code.
- **Keep the file as is:** use Copy for AI, which redacts only the copy.
- **Too noisy?** Raise `maximinion.secretDiagnostics.minConfidence`, or turn warnings off with `maximinion.secretDiagnostics.enabled`. Environment variable references such as `process.env.API_KEY` are never flagged.

## The Refiner

The Refiner is the analysis pipeline behind **Run Refiner on Active File (Signal Report)**. Use it on large files to decide what is worth sending, or to shrink them.

1. **Secret scrubbing:** likely secrets are replaced with `[REDACTED_…]`.
2. **Entropy scoring:** Shannon entropy measures information density. `HIGH` means dense, varied content (usually real logic). `LOW` means repetitive content such as imports, generated code, or long comment blocks, which is a good candidate to trim.
3. **Semantic folding** (optional, off by default): a local [Ollama](https://ollama.com) model summarizes the code. The summary is lossy, so review it. To enable it, start Ollama (`ollama serve`), install a model (`ollama pull phi3`, or use one from `ollama list`), turn on `maximinion.semanticFolding.enabled`, and set `maximinion.semanticFolding.model` if you're not using `phi3`. Run **MaxiMinion: Test Semantic Folding Setup (Ollama)** (also in the sidebar and linked from the setting) to check that Ollama is reachable and the model is installed, and to time a sample fold. Turning folding on, or changing its model, runs the same check; if it fails, folding is turned off again and you're told how to fix it. The sidebar shows whether folding is ready. Folding shows a progress notification that you can cancel. Ollama cloud models (for example `gpt-oss:120b-cloud`) run on another host, so Ollama would send your code there; MaxiMinion refuses them unless you turn on `maximinion.semanticFolding.allowRemoteModels` in your user settings.

The refined text opens in a preview tab, and your file is not changed. A report with a plain-English explanation of each step is written to **View → Output → MaxiMinion**.

## Commands

All commands are in the Command Palette under **MaxiMinion:**.

- `Copy for AI (Sanitized)`: see [Copy for AI](#copy-for-ai).
- `Copy Context Pack for AI (Sanitized)` and `Refresh Context Pack`: see [Context Pack](#context-pack).
- `Show Dependency Graph`: see [Dependency graph](#dependency-graph).
- `Set Token Budget`: pick a token budget for Copy for AI and the Context Pack from common sizes, or enter your own.
- `Preview Sanitized File`: opens a redacted copy of the active file in a preview tab.
- `Copy Sanitized File (Plain Text)`: copies the redacted text with no labels or fences.
- `Run Refiner on Active File (Signal Report)`: see [The Refiner](#the-refiner).
- `Open Settings`: opens the MaxiMinion settings.
- `Test Semantic Folding Setup (Ollama)`: checks that Ollama is reachable and the folding model is installed, then times a sample fold.
- `Show Activity Log`: see [Activity log](#activity-log).
- `Show Security Status`: see [Security status](#security-status).
- `Get Started & Help`: opens the walkthrough.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `maximinion.tokenBudget` | `8000` | Estimated token budget for Copy for AI, the Context Pack, and the status bar. `0` disables budget warnings and Context Pack selection. |
| `maximinion.copyForAI.compactWhitespace` | `true` | Remove trailing whitespace (except in Markdown) and collapse repeated blank lines in Copy for AI output. |
| `maximinion.statusBar.enabled` | `true` | Show the estimated token count in the status bar. |
| `maximinion.contextPack.include` | `**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}` | Files the Context Pack ranks. |
| `maximinion.contextPack.maxFiles` | `2000` | Most files the Context Pack reads and ranks. |
| `maximinion.chat.enabled` | `true` | Let `@maximinion` and `#maximinionContext` share the sanitized Context Pack with the chat model. User settings only. |
| `maximinion.secretDiagnostics.enabled` | `true` | Show inline warnings for likely secrets in open files. User settings only. |
| `maximinion.secretDiagnostics.minConfidence` | `0.75` | Minimum pattern confidence (0–1) for inline warnings. Raise it to reduce false positives. User settings only. |
| `maximinion.secretScrubbing.enabled` | `true` | Enable secret scrubbing for Copy for AI and the Refiner commands. User settings only. |
| `maximinion.entropyScoring.enabled` | `true` | Enable Shannon entropy scoring. |
| `maximinion.semanticFolding.enabled` | `false` | Enable semantic folding via a local Ollama instance at `http://localhost:11434`. Requires entropy scoring to be enabled. |
| `maximinion.semanticFolding.model` | `phi3` | Installed Ollama model used for semantic folding (see `ollama list`). |
| `maximinion.semanticFolding.allowRemoteModels` | `false` | Allow Ollama cloud models, which send your code to another host. User settings only. |
| `maximinion.manifest.exportFormat` | `json` | Format (`json` or `markdown`) used for the report logged to the output channel. |

## Notes

- Secret detection is pattern-based and cannot guarantee that every sensitive value is found. Review the output before sharing it.
- Inline warnings skip environment variable references (such as `process.env.API_KEY`) and lower-confidence patterns by default; lower `maximinion.secretDiagnostics.minConfidence` to see more.
- Token counts are estimates (~4 characters per token). Actual counts vary by model.
- MaxiMinion works in Restricted Mode (untrusted folders). Semantic folding can only be enabled from user settings until the workspace is trusted.
- Secret protection settings (`secretScrubbing.enabled`, `secretDiagnostics.enabled`, `secretDiagnostics.minConfidence`) and `chat.enabled` can only be changed in your user settings. Values in a workspace's `.vscode/settings.json` are ignored, so a repository cannot turn redaction off or chat sharing on.
- Requires VS Code 1.95 or later. `@maximinion` needs a chat model: sign in to GitHub Copilot (or another chat provider) first, or VS Code reports "Language model unavailable". Copy for AI and Copy Context Pack work without one.
- The Refiner preview contains only the refined text (no report wrapper), so it can be copied straight into an LLM prompt with minimal token overhead. Full run details are in the **MaxiMinion** output channel.

## Install

Install **MaxiMinion** from the Extensions view (search "MaxiMinion"), or run:

```bash
code --install-extension maximinion.maximinion
```

### Build from source

From the root of the [repository](https://github.com/dev-rb-hub/maximinion-ce):

```bash
npm ci
npm run build
npm run package --workspace packages/vscode-extension
code --install-extension packages/vscode-extension/maximinion-<version>.vsix
```

Replace `<version>` with the `version` in [package.json](package.json).

## Licensing & Compliance

*"MaxiMinion.AI Community Edition is an independent, zero-cost tool provided strictly under the MIT License. The provision of this free tier does not constitute an operation in trade or commerce under the Australian Consumer Law (ACL), and the standard statutory consumer guarantees do not apply to this zero-cost release."*

This Community Edition is provided completely free of charge for evaluation and individual use. The software is provided 'AS IS' without warranties of any kind. See [LICENSE](LICENSE).
