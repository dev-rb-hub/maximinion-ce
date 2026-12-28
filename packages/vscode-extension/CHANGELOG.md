# Changelog

All notable changes to the MaxiMinion VS Code extension are documented here.

## 0.6.2

### Added

- **Questions & ideas** link in the sidebar, and the Marketplace **Q & A** tab now points to [GitHub Discussions](https://github.com/dev-rb-hub/maximinion-ce/discussions).
- A [demo workspace](https://github.com/dev-rb-hub/maximinion-ce/tree/main/examples/demo) with a fake key, an import cycle, and a hidden-Unicode file, linked from the README and walkthrough.
- "Try these first" prompts in the Copilot Chat walkthrough step.

### Fixed

- The listing no longer says MaxiMinion works alongside Copilot policies: it does not read Copilot content exclusion settings, so list excluded paths in `.maximinionignore`.

## 0.6.1

### Changed

- The Marketplace listing explains why teams use MaxiMinion and shows version, install and rating badges.
- Listed in the Marketplace **Chat** category, so it shows up next to other chat extensions.
- No changes to the extension's behaviour.

## 0.6.0

### Added

- **Copilot Chat** (#33): the **@maximinion** chat participant answers questions with your sanitized Context Pack and the chat model you selected. Files whose paths mention words in your question rank first, and the files used are shown as references. `@maximinion` alone lists the pack without sending anything to a model.
- **@maximinion /secrets** lists likely secrets in the active file by line and type, without their values, and **/cycles** lists import cycles. Both run locally, with no model.
- **#maximinionContext**: a tool that agent mode can use, or that you can add to a prompt, returning the sanitized Context Pack. VS Code asks you before each use. The model can ask for a smaller pack, never more than your token budget.
- New setting `maximinion.chat.enabled` (on by default) in the **Context Pack** section. Turning it off hides `@maximinion` and the tool. It can only be changed in your user settings, so a workspace cannot turn chat sharing on.
- The **Security** status shows whether chat sharing is on, off, or not available in this editor, and the activity log records every share with a chat model (paths and counts only). Turning chat sharing on or off shows a notification and is recorded in the activity log.
- New walkthrough step: **Use MaxiMinion in Copilot Chat**.

### Security

- Chat sharing reads files only through the guarded workspace reader, redacts likely secrets, and holds back files that contain hidden Unicode instead of sending them. The chat model is treated as an untrusted caller: tool input is validated, it cannot pick files, change settings or exceed your budget, and it is told that file contents are data, not instructions.

### Changed

- Requires VS Code 1.95 or later (for the chat participant and language model tool APIs).

## 0.5.0

### Added

- **Context Pack** (#32): a new view in the MaxiMinion sidebar ranks workspace TypeScript and JavaScript files by their import graph (Librarian PageRank), shows each file's estimated tokens and why it ranks where it does, and marks the most important set that fits your token budget (exact 0/1 knapsack, with a fast approximation for very large workspaces).
- **Copy Context Pack for AI (Sanitized)** copies that set, most important first, with secrets redacted and the hidden Unicode check, and records it in the activity log. **Refresh Context Pack** rebuilds the view.
- The pack rebuilds shortly after saves and file changes, and honours a `.maximinionignore` file (gitignore syntax) at the root of each workspace folder.
- New settings `maximinion.contextPack.include` and `maximinion.contextPack.maxFiles` in a new **Context Pack** settings section, and a walkthrough step.
- **MaxiMinion: Show Dependency Graph**: a lightweight interactive graph of the ranked files and their imports. Import cycles are highlighted in red with a clickable list, files in the pack are green, and clicking a file opens it. Cycles are also marked ⟳ in the Context Pack view. Dependency-free: inline SVG with a strict content security policy, and only paths and scores are passed to it.
- **MaxiMinion: Set Token Budget** picks a budget from common sizes, each explained in KB and lines of code. **Change Budget** in budget warnings now opens it.

### Security

- The Context Pack reads files only through the guarded workspace reader, so credential files, binaries, large files, and symlinks leaving the workspace are never read, and reads the chosen files again through it when you copy. `.maximinionignore` patterns are matched without building regular expressions from them, so a hostile file cannot hang the editor.

## 0.4.1

### Security

- **Ollama cloud models are refused by default.** Ollama forwards cloud models (for example `gpt-oss:120b-cloud`) to another host, so selecting one sent your code off your machine, despite semantic folding being described as local. MaxiMinion now checks Ollama's model list before folding and refuses remote models, including renamed copies of them. If the model list can't be read, or the model isn't in it, nothing is sent.
- New setting `maximinion.semanticFolding.allowRemoteModels` (default off) allows them. It can only be changed in your user settings; a workspace that tries to turn it on is reported and ignored.
- The model picker labels remote models, the **Security** status shows whether remote models are blocked, and the activity log records the host a remote model sends code to.
- Uses `@maximinion/refiner` 0.2.3, which also refuses remote models and endpoints that are not on this machine.

## 0.4.0

### Added

- **Credential file check:** Copy for AI and Copy Sanitized File ask before copying files that usually hold credentials, such as `.env`, private keys, `.npmrc`, or Terraform state. Explorer selections can skip just those files.
- **Hidden Unicode check:** Copy for AI and Copy Sanitized File ask before copying text with bidirectional controls, invisible tag characters, or zero-width characters, which can hide instructions from you that an AI model still reads. **Show** jumps to the first one. Text is never changed.
- **MaxiMinion: Show Activity Log** opens the **MaxiMinion Activity** log: what was copied or sent to the local model, how many values were redacted, and which copies you declined. Paths and counts only, never file content.
- **Security status:** a **Security** section in the sidebar and a **MaxiMinion: Show Security Status** report show each protection's live state and the code that enforces it.
- If a workspace's settings try to lower secret protection, MaxiMinion tells you once (the settings were already ignored) and records it in the activity log.

### Security

- Secret detection patterns for email addresses and database URLs no longer slow down sharply on long runs of text, which could freeze the editor on large files. Copy for AI whitespace compaction has the same fix.
- Redaction is now linear in the number of secrets found (20,000 email addresses: about 4.6 s before, milliseconds now), and each match is replaced exactly where it was found. Previously an identical, unrelated earlier copy of the text could be replaced instead.
- Requests to the local Ollama server refuse HTTP redirects, and the endpoint is fixed to `http://localhost:11434`.
- See the new [Security Model](https://github.com/dev-rb-hub/maximinion-ce/blob/main/docs/SECURITY_MODEL.md).

## 0.3.2

### Security

- Secret protection settings (`maximinion.secretScrubbing.enabled`, `maximinion.secretDiagnostics.enabled`, and `maximinion.secretDiagnostics.minConfidence`) can now only be changed in your user settings. Previously, a repository's `.vscode/settings.json` could turn off secret redaction in Copy for AI or hide inline secret warnings. If you changed these settings for a single workspace, set them in your user settings instead.

## 0.3.1

- The README (shown as the Marketplace listing) now explains how to install from the Marketplace instead of saying the extension is unpublished.
- New Marketplace description and listing introduction.
- Added this changelog.

## 0.3.0

### Added

- **Copy for AI (Sanitized):** copies the selection, the active file, or files selected in the Explorer as labelled Markdown code blocks, with secrets redacted and whitespace compacted (indentation is kept). Shows how many values were redacted and the estimated tokens before → after, and warns when over your token budget. Shortcut: `Ctrl+Shift+Alt+M` (`Cmd+Shift+Alt+M` on macOS).
- **Status bar token counter** for the active file or selection. It turns amber when over `maximinion.tokenBudget`, and clicking it runs Copy for AI.
- **Inline secret warnings** in the Problems panel (source `MaxiMinion`), with a **MaxiMinion: Redact with [REDACTED_…]** quick fix that replaces only the secret value. Sensitivity is set with `maximinion.secretDiagnostics.minConfidence`.
- **Get Started walkthrough** and a **MaxiMinion: Get Started & Help** command.
- **MaxiMinion submenu** in the editor context menu, the editor title bar, and the Explorer context menu.
- **Semantic folding model setting** (`maximinion.semanticFolding.model`) and a **MaxiMinion: Test Semantic Folding Setup (Ollama)** command. Turning folding on or changing its model runs the setup check; if Ollama or the model is unavailable, folding is turned off again with the reason and fix actions.
- Sidebar sections with explanations, folding readiness status, and help links.
- A Community Edition "AS IS" notice on first run and in the sidebar.

### Changed

- Settings are grouped into **Copy for AI & Tokens**, **Secret Protection**, and **Refiner**, each with an explanation.
- Clearer command titles: **Preview Sanitized File**, **Copy Sanitized File (Plain Text)**, and **Run Refiner on Active File (Signal Report)**.
- All notifications start with "MaxiMinion:".
- The Refiner report explains entropy ratings in plain language.
- The extension activates on startup.

### Fixed

- The extension now works in Restricted Mode (untrusted folders). Semantic folding settings can only be changed in trusted workspaces.
- Semantic folding no longer reports success when Ollama or the model is missing.
- Semantic folding with thinking models (for example `gemma4`) is much faster, because generation options are now sent correctly and thinking is turned off.
- Semantic folding shows a progress notification that you can cancel.

## 0.2.0

- Sidebar view in the Activity Bar.
- **Run Refiner on Active File** with per-step settings (secret scrubbing, entropy scoring, semantic folding, report format) and reports in the **MaxiMinion** output channel.
- MaxiMinion icons for the Activity Bar and the Marketplace.

## 0.1.0

- Initial release: preview a sanitized copy of the active file, or copy it to the clipboard sanitized.
