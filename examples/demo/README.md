# MaxiMinion demo workspace

A tiny TypeScript project for trying MaxiMinion in about a minute. Everything in it is fake.

| File | What it shows |
| --- | --- |
| `src/auth/session.ts` | A fake API key and database URL, for secret warnings and redaction |
| `src/util.ts`, `src/config.ts` | Two files that import each other: an import cycle |
| `src/hidden.ts` | A comment with a hidden right-to-left override character |

## Try it

1. Install [MaxiMinion](https://marketplace.visualstudio.com/items?itemName=maximinion.maximinion) and open this folder in VS Code (`code examples/demo`).
2. Open `src/auth/session.ts`: both fake values are underlined and listed in the **Problems** panel. Press `Ctrl+.` on one to see the **Redact** quick fix.
3. Press `Ctrl+Shift+Alt+M` (**Copy for AI**) and paste somewhere: the values are `[REDACTED_…]`.
4. Open the MaxiMinion sidebar: the **Context Pack** ranks `util.ts` first, because most files import it. **Show Dependency Graph** draws the cycle in red.
5. In Copilot Chat (signed in), try:
   - `@maximinion how is this project structured?`
   - `@maximinion /secrets` with `session.ts` open
   - `@maximinion /cycles`
   - In agent mode: `Summarise this project #maximinionContext`

   `hidden.ts` is held back from chat because of its hidden character, and **Copy Context Pack** asks before copying it.
6. Run **MaxiMinion: Show Activity Log** to see what was shared (paths and counts only).

Questions or ideas? Join [Discussions](https://github.com/dev-rb-hub/maximinion-ce/discussions).
