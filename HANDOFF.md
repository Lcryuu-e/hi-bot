# Hi Bot development handoff

_Read this first when starting a fresh session; update it at each milestone._

## Current state (2026-12-21)

- Product repo: `dsh-app/` (branch `ea-app`).
- GitHub: `https://github.com/Lcryuu-e/hi-bot` (private; `origin`). `upstream` remains `deepseek-ai/deepseek-harness`.
- Latest commits:
  - `cd698325` — `release(dsh): 0.2.2-rc.4`.
  - `6f13223f` — add the standalone Bot design-spec download to the import dialog; bundle the standard with the desktop runtime.
  - `f923720f` — `release(dsh): 0.2.2-rc.3`; all workspace package versions now share the release version.
- New package (0.2.2-rc.4):
  `/Users/l-unicorn/Desktop/Hi Bot-0.2.2-rc.4-mac-arm64-unsigned.dmg`
  - 279,869,730 B; SHA-256 `e243f020e6fe68f1cc822c52d73905d474bdafcd46759f08d97ecd8b4301f6ed`.
  - GitHub Release: `https://github.com/Lcryuu-e/hi-bot/releases/tag/v0.2.2-rc.4` (DMG + SHA256SUMS.txt).
  - Unsigned. Packaging smoke passed; the runtime app.asar includes `HIBOT-BOT-DESIGN.md` and the new design-spec API.
- The “导入 Bot 模板” dialog now has two separate downloads: the importable Markdown template and the companion `HIBOT-BOT-DESIGN.md`; the import format is unchanged.
- Fresh workspaces seed only `bot_lead`; default researcher and engineer are removed. Existing workspaces keep their saved worker Bots and saved persona; no automatic migration.
- This workstation’s workspace was manually reset on 2026-12-21 at the user’s request. Backup: `/Users/l-unicorn/Desktop/HiBot-workspace-backup-20261221-114142`; login credentials and profile config were preserved.
- Bot design standard: [HIBOT-BOT-DESIGN.md](HIBOT-BOT-DESIGN.md). Seed, new-Bot dialog and both template downloads are aligned; existing saved personae remain preserved.
- Last local verification: EA host + EA UI 142 passed; root typecheck, full build and packaging smoke passed; the packaged Host returned the design standard over both the Markdown and JSON API forms. The full desktop suite was not rerun for this release.
- User decisions: no data migration / no old-data relocation (F-4 out of scope). Other tests are owned by the test agent.

## Next step

1. Test agent validates the rc.4 package (fresh `HIBOT_HOME` for the default-only-lead state, the two Bot downloads, and the new-Bot dialog); fix only real defects that come back.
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
