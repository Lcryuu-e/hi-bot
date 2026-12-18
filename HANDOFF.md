# Hi Bot development handoff

_Read this first when starting a fresh session; update it at each milestone._

## Current state (2026-12-18)

- Product repo: `dsh-app/` (branch `ea-app`).
- GitHub: `https://github.com/Lcryuu-e/hi-bot` (private; `origin`). `upstream` remains `deepseek-ai/deepseek-harness`.
- Latest commits:
  - `a55fa936` — P2-4 full pagination; P2-5 real app version.
  - `eb9d6493` — R22 P1-01 ontology runtime, P1-02 profile patch removal, main bot renamed `bot主管`.
  - `60f6b551` — independent Hi Bot home (`~/.hibot`) and identity (`com.hibot.desktop`).
- New package (built after `a55fa936`, QA passed by the test agent):
  `/Users/l-unicorn/Desktop/Hi Bot-0.2.2-rc.2-mac-arm64-unsigned.dmg`
  - static check: `dsh/ontology/domains/project-delivery/manifest.yaml` is in the app archive.
  - GitHub Release: `https://github.com/Lcryuu-e/hi-bot/releases/tag/v0.2.2-rc.2` (DMG + SHA-256).
- Last local verification: 2412 passed / 60 skipped for desktop + desktop-host + EA host + EA UI; host/client/desktop builds passed.
- User decisions: no data migration / no old-data relocation (F-4 out of scope). Other tests are owned by the test agent.

## Next step

1. Test agent has passed the package; fix only defects that come back from it.
2. Do not re-run the full suite unless a shared surface changed.
3. Upload future changes to `origin`; never push to `upstream`. Never request a GitHub token in chat.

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
