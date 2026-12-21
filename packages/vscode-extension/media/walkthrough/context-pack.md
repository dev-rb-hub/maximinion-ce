# Context Pack

The **Context Pack** view (in the MaxiMinion sidebar) answers: *which files should an AI model see first?*

## How files are ranked

The Librarian reads your TypeScript and JavaScript files, resolves their local imports, and ranks each file with PageRank: a file imported by many files, or by other important files, ranks high. Hover a file to see why, for example *Imported by 12 files (api.ts, cli.ts, server.ts and 9 more)*.

## How the pack is chosen

Files marked with a green check are in the pack: the set with the most combined importance that fits your token budget (`maximinion.tokenBudget`). Each file's estimated tokens are shown next to it.

**Copy Context Pack** (the copy icon in the view title) copies those files, most important first, with secrets redacted, the same way as **Copy for AI**.

## What is read

- Only files inside your workspace folders. Credential files (such as `.env` and private keys), binaries, symlinks that leave the workspace, and files over 512 KB are never read.
- `node_modules`, `.git`, and build output are skipped.
- Add a `.maximinionignore` file (gitignore syntax) at the root of a workspace folder to leave out more, for example generated clients or fixtures.

The pack rebuilds a moment after you save a file.
