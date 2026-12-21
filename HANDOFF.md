# Hi Bot development handoff

_Read this first when starting a fresh session; update it at each milestone._

## Current state (2026-12-21)

- Product repo: `dsh-app/` (branch `ea-app`).
- GitHub: `https://github.com/Lcryuu-e/hi-bot` (private; `origin`). `upstream` remains `deepseek-ai/deepseek-harness`.
- Latest commits:
  - `f923720f` — `release(dsh): 0.2.2-rc.3`; all workspace package versions now share the release version.
  - `3f5f5f37` — default Bots and Markdown template aligned with the standard; default worker seeds removed.
  - `cb5882fb` — Bot design standard added.
- New package (0.2.2-rc.3):
  `/Users/l-unicorn/Desktop/Hi Bot-0.2.2-rc.3-mac-arm64-unsigned.dmg`
  - 279,817,166 B; SHA-256 `e6efa14a10eb2b07a49bb2bf1412f389b838c1a92e7411bfc63879a7051e649e`.
  - GitHub Release: `https://github.com/Lcryuu-e/hi-bot/releases/tag/v0.2.2-rc.3` (DMG + SHA256SUMS.txt).
  - Unsigned. Packaging smoke passed; the runtime app.asar bundle contains the new lead/template and no `bot_researcher`/`bot_engineer`.
- Fresh workspaces now seed only `bot_lead`; default researcher and engineer are removed. Existing workspaces keep their saved worker Bots and saved persona; no migration was performed.
- Bot design standard: [HIBOT-BOT-DESIGN.md](HIBOT-BOT-DESIGN.md). Seed, new-Bot dialog and downloadable Markdown template now meet it for new Bots. Existing saved personae remain preserved.
- Last local verification: EA host + EA UI 141 passed; root typecheck, full build and packaging smoke passed. The full desktop suite was not rerun for this release.
- User decisions: no data migration / no old-data relocation (F-4 out of scope). Other tests are owned by the test agent.

## Next step

1. Test agent validates the rc.3 package (fresh `HIBOT_HOME` for the default-only-lead state, plus the downloadable template and new-Bot dialog); fix only real defects that come back.
2. Do not re-run the full suite unless a shared surface changed.
3. Future release bumps: `pnpm run release:dsh <version>` (creates the release commit); this fork tags GitHub releases as `v<version>`. DMG uploads go to GitHub Releases, not git.
4. Upload future changes to `origin`; never push to `upstream`. Never request a GitHub token in chat.

## Working rules

- Data root `~/.hibot` (override `HIBOT_HOME`); appId `com.hibot.desktop`.
- Packaging (npm registry was flaky): `DSH_DESKTOP_NPM_REGISTRY=https://registry.npmmirror.com pnpm run package:desktop:mac:arm64:unsigned`.
- Tests: `env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS pnpm exec vitest run <targets>`.
- Read only targeted ranges, pipe command output through `tail`/`head`, and run only the tests/builds the change needs.

## Token economy

- Long conversation history is the main cost. Start each new milestone in a **fresh session** whose first message is:
  `Read dsh-app/HANDOFF.md and continue; give conclusions first, do not replay history.`
- To continue in the same session, update this file first, then run `/compact` from the input box.
- One task per session; refer to commits and files instead of pasting old reports; keep replies short.
