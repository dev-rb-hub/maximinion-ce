# FAQ: AI chat, secrets, and context

Answers to common questions about sharing code with AI coding assistants safely, using MaxiMinion Community Edition (free, local, MIT).

## How do I stop Copilot Chat from seeing my API keys?

Install the [MaxiMinion extension](https://marketplace.visualstudio.com/items?itemName=maximinion.maximinion) and use `@maximinion` or `#maximinionContext` in Copilot Chat instead of pasting code. Likely secrets (API keys, cloud credentials, tokens, private keys, database URLs with passwords) are replaced with `[REDACTED_…]` before the chat sees them, and credential files such as `.env` are never read. For anything you paste yourself, use **Copy for AI** (`Ctrl+Shift+Alt+M`), which redacts the copy.

Detection is pattern-based, so review what you share. MaxiMinion does not read your organisation's Copilot content exclusion settings, so the Context Pack and `@maximinion` can still include a file your organisation excluded from Copilot. Add those paths to a `.maximinionignore` file (gitignore syntax) at the root of the workspace folder, or turn chat sharing off with `maximinion.chat.enabled`.

## How do I find secrets in my code before sharing it with AI?

Open the file: likely secrets are underlined and listed in the **Problems** panel with the source `MaxiMinion`. Press `Ctrl+.` on a value to redact it in place. In Copilot Chat, `@maximinion /secrets` lists them by line and type without showing the values.

## How do I give Copilot Chat the right files for my question?

Ask `@maximinion <your question>`. MaxiMinion ranks your workspace files by how widely they are imported (PageRank over the import graph), moves files whose paths mention words in your question to the front, and gives the chat the most important set that fits your token budget. The files used are listed as references. In agent mode, add `#maximinionContext` to a prompt.

## Which files should I send to an LLM?

Usually the most central ones: files many others import (shared types, core services, configuration), plus the files your question is about. The **Context Pack** view in the MaxiMinion sidebar shows this ranking, why each file ranks where it does, and which files fit your budget. **Copy Context Pack** copies them, most important first, with secrets redacted.

## How many tokens is my code, and how much should I send?

The status bar shows an estimate (about 4 characters per token) for the current file or selection, and turns amber over your budget. **MaxiMinion: Set Token Budget** offers common sizes, for example ~8,000 tokens (about 31 KB or 800 lines of code). Smaller, well-chosen context often gets better answers than whole repositories.

## How do I find circular imports in a TypeScript or JavaScript project?

Run **MaxiMinion: Show Dependency Graph**: import cycles are drawn in red with a clickable list. In Copilot Chat, `@maximinion /cycles` lists them.

## Can hidden characters in code trick an AI model?

Yes. Bidirectional controls and invisible characters can hide text that a person doesn't see but an AI model reads (prompt injection, "Trojan Source"). MaxiMinion asks before copying text that contains them and holds such files back from chat.

## Does MaxiMinion send my code anywhere?

No, not by itself. It has no telemetry, no account, and no servers. Code goes only where you send it: your clipboard, the chat model you chose in VS Code when you use `@maximinion` or `#maximinionContext`, or, if you turn on optional semantic folding, your local Ollama server. Folding uses local models only, unless you also turn on `maximinion.semanticFolding.allowRemoteModels` in your user settings: Ollama then forwards code sent to cloud models (for example `gpt-oss:120b-cloud`) to another host. Every share is recorded in **MaxiMinion: Show Activity Log** (paths and counts, never content). See the [Security Model](SECURITY_MODEL.md).

## Can a repository turn these protections off?

No. Secret redaction, inline warnings, and chat sharing (`maximinion.chat.enabled`) can only be changed in your user settings. If a workspace's settings try, MaxiMinion ignores them and tells you.

## Does it work in Cursor, Windsurf, or other editors?

Copy for AI, the Context Pack, and secret warnings work in VS Code-based editors that install VS Code extensions. `@maximinion` and `#maximinionContext` need VS Code's chat APIs (VS Code 1.95 or later). A local MCP server for other AI tools is planned ([#63](https://github.com/dev-rb-hub/maximinion-ce/issues/63)).

## Is it free?

Yes. Community Edition is free and MIT-licensed, provided AS IS. Paid editions (automatic context injection, hosted gateway, team features) are planned and not yet available.
