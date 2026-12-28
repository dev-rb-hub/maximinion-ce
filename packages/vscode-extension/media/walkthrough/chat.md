# Use MaxiMinion in Copilot Chat

MaxiMinion can give the Chat view the same sanitized **Context Pack** you copy with **Copy Context Pack**, without copying and pasting.

## Ask @maximinion

In the Chat view, start a message with **@maximinion**:

- `@maximinion how does authentication work?` answers using the Context Pack. Files whose paths mention words from your question (here, *authentication*) are ranked first.
- `@maximinion` on its own lists the files in the pack and sends nothing to a model.
- `@maximinion /secrets` lists likely secrets in the active file, by line and type. Values are not shown, and nothing is sent to a model.
- `@maximinion /cycles` lists import cycles in your workspace, also without a model.

The answer comes from the model you have selected in the Chat view, so sign in to GitHub Copilot first; without a model, VS Code reports "Language model unavailable".

## Try these first

- `@maximinion how is this project structured?`
- `@maximinion /secrets` with a file open
- In agent mode: `Summarise this project #maximinionContext`

Want a safe place to try? Open the [demo workspace](https://github.com/dev-rb-hub/maximinion-ce/tree/main/examples/demo): it has a fake key, an import cycle, and a hidden-Unicode file.

## Let the agent use it

In agent mode, add **#maximinionContext** to a prompt, or let the agent pick the **MaxiMinion Context Pack** tool itself. Each time it is used, VS Code asks you first.

## What is shared

- Only Context Pack files, within your token budget. The model can ask for a smaller pack, never a bigger one.
- Likely secrets are redacted, as in **Copy for AI**. Credential files (such as `.env` and private keys) are never read.
- Files that contain hidden Unicode characters, which can carry instructions you can't see, are held back.
- Every share is recorded in **MaxiMinion: Show Activity Log** (paths and counts only).

To turn chat sharing off, untick `maximinion.chat.enabled` in your user settings.
