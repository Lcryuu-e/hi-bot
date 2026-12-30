# Hi Bot development handoff

_Read this first when starting a fresh session; update it at each milestone._

## 2026-12-30 — 0.2.2-rc.6 本地打包

- 版本已 bump 到 `0.2.2-rc.6`；tag `v0.2.2-rc.6` 指向发布记录提交。GitHub Release：`https://github.com/Lcryuu-e/hi-bot/releases/tag/v0.2.2-rc.6`（推送 `ea-app` 和该 tag 后生效）。
- 新包：`dsh-app/apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/hi-bot-0.2.2-rc.6-mac-arm64-unsigned.dmg`（284,698,049 B；SHA-256 `f75465b0b6f8181aadf43ad4de4f263dbf48bb6429f18c318a5d8d462317772f`）。未签名，打包冒烟通过。
- 包含：文档 AI 共创真实接入；Excel/Word 原生预览刷新；`/plan` 菜单隐藏；Windows x64 打包指南 [HIBOT-WINDOWS-BUILD.md](HIBOT-WINDOWS-BUILD.md)。
- Windows：本机不能交叉构建。rc.5 的 Release 同时附有 `hi-bot-0.2.2-rc.5-win-x64-unsigned.exe`，本次在 Windows x64 上按指南打包后再补资产。
- 打包修复：文档编辑把 ExcelJS 带入 Host runtime，`exceljs@4.4.0` 补丁从 `workspace-only` 改为 `shared`；pty 冒烟失败是沙箱阻止 `posix_openpt`，不是产品问题。

## 2026-12-28 — AI 共创真实接入

- 文档预览头部新增「AI 共创」action（`packages/ea/ui/src/client/documents/DocCoeditAction.tsx`），以全屏 iframe 打开当前文档；保存返回后按钮变为「继续共创」。
- 编辑器页面位于 `apps/web/public/previews/ai-coedit/`，只接受 `embed=1&path=...&sessionId=...`，已移除样本文档与本地 mock 改写；产品页随 Web 构建发布。
- EA Host 新接口 `/enterprise/api/documents/{load,save,ai,complete}`：真实 `.md` / `.docx` / `.xlsx` 读写，版本校验（冲突返回 409），Word/Excel/Markdown 转换，模型改写与完成摘要。
- 产出 Bot 归属优先取任务产物 `task.assigneeBotId` 与委派 `delegation.botId`；未登记的工作区文件走当前会话链接。无法识别时由用户明确选择，不默认主 Bot。
- 模型调用走 `ctx.llm`，使用产出 Bot 的 provider/model、persona、profile、Bot 记忆快照和项目记忆；客户端不持有密钥。完成时只写一条项目共享记忆摘要，并向主 Bot 写交付交接；个人委派写给父会话，不写主 Bot 私有记忆。
- 已知边界：Markdown 只保留标准 Markdown 格式；Word 转换会简化页眉页脚和复杂版式；Excel 只编辑首个工作表，其余保留；单表上限 500 行 × 100 列。
- 验证：`pnpm exec vitest run packages/ea/host/tests/document-coedit.spec.ts`（3 项通过）；临时真实 Host 组合下的浏览器验证覆盖 Markdown/Excel 编辑、自动保存、保存返回、完成与产出 Bot 选择；另在隔离的真实 Web 组合（独立 DSH_HOME/HIBOT_HOME）中验证了预览头部入口、iframe 加载和真实 DeepSeek 模型改写落盘。未执行桌面安装包构建。
- 修复：连续编辑同一段时，整段选择（含三击和选区尾部空行）不再把文字移出段落；修改记录改为引用原块，选区收窄到实际文字，重复修改与回撤已复测。
- AI 上下文收紧：首次改写读取一次全文生成文档记忆，后续每次只带文档记忆、实时大纲、章节路径、当前段落/表格行和 Bot/项目记忆，不再每次带全文。后续每次改写只调用一次模型，已移除逐次改前分析和「修改依据」UI。
- 修复：含「结合全文」「保持全文方向和目标」的局部指令不再误判为整篇改写；明确的「全文润色」仍走整篇保护提示。
- 修复：重点词汇标注此前被当作整段改写。现在按 mark 任务处理：模型只返回原文中的 2–6 个关键词，Host 校验不是整段且长度受限，编辑器只标记这些词而不改正文；Word 使用原生高亮，Markdown 改用加粗，修改记录列出已标注词并可回撤。
- 修复：Excel 共创保存后原生预览仍显示旧内容或公式结果为空。保存返回会主动刷新原生预览，表格渲染器在收到新工作簿字节后重新挂载；保存时写入编辑器计算出的公式缓存结果，保留公式本身。实测 A1 修改和 C4 的 AVERAGE 结果保存后立即同步。Word 原生高亮在重开再保存后也保留。
- 后续：富文本 Word/Markdown 保真与 provider 429 节流。

## 2026-12-29 — /plan 菜单隐藏

- Hi Bot 的斜杠菜单不再显示上游 `/plan`：EA UI 调用 `commandUi.hide('plan')`；命令仍保留，手输 `/plan` 仍可执行。`/compact` 与 EA 的 `plan_submit` 计划流程不变。
- 验证：`ui-commands` 152 项、EA UI 4 项单测通过；隔离 HiBot 预览的标准模式主 Bot 菜单已无 `/plan`。

## Current state (2026-12-30)

- Product repo: `dsh-app/` (branch `ea-app`).
- GitHub: `https://github.com/Lcryuu-e/hi-bot` (public; `origin`). `upstream` remains `deepseek-ai/deepseek-harness`.
- Latest commits:
  - `fb2548df` — `fix(desktop): ship the patched ExcelJS parser in the runtime`.
  - `90dedfdd` — `release(dsh): 0.2.2-rc.6`.
  - `b7b44216` — document AI co-creation, Excel/Word preview refresh, `/plan` menu hide, Windows build guide.
  - `91864a16` — docs: record Hi Bot 0.2.2-rc.5 release.
- New package (0.2.2-rc.6):
  `dsh-app/apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/hi-bot-0.2.2-rc.6-mac-arm64-unsigned.dmg`
  - 284,698,049 B; SHA-256 `f75465b0b6f8181aadf43ad4de4f263dbf48bb6429f18c318a5d8d462317772f`.
  - GitHub Release: `https://github.com/Lcryuu-e/hi-bot/releases/tag/v0.2.2-rc.6` (DMG + SHA256SUMS.txt).
  - Unsigned. Packaging smoke passed.
- Bot hub avatar rule: the three large shortcut slots use fixed looks in order — green circle, purple square, blue circle; they no longer read the Bot's stored avatarColor. Compact list rows still derive color and shape from the name with adjacent-different fallback.
- The “导入 Bot 模板” dialog has two separate downloads: the importable Markdown template and the companion `HIBOT-BOT-DESIGN.md`; the import format is unchanged.
- Fresh workspaces seed only `bot_lead`; default researcher and engineer are removed. Existing workspaces keep their saved worker Bots and saved persona; no automatic migration.
- This workstation’s workspace was manually reset on 2026-12-21 at the user’s request. Backup: `/Users/l-unicorn/Desktop/HiBot-workspace-backup-20261221-114142`; login credentials and profile config were preserved. The user has since recreated a PRD worker Bot.
- Bot design standard: [HIBOT-BOT-DESIGN.md](HIBOT-BOT-DESIGN.md). Seed, new-Bot dialog and both template downloads are aligned; existing saved personae remain preserved.
- Last local verification: focused tests passed (document co-creation 3, Excel preview 18, ui-commands 152, EA UI 4, runtime patch policy 16); root typecheck and full build passed; unsigned macOS packaging smoke passed. The full desktop suite was not rerun for this release.
- User decisions: no data migration / no old-data relocation (F-4 out of scope). Other tests are owned by the test agent.

## Next step

1. Test agent validates the rc.6 package (document AI co-creation, preview refresh, `/plan` menu hide); fix only real defects that come back.
2. Add the Windows x64 asset and its SHA-256 to the Release after the Windows build.
3. Do not re-run the full suite unless a shared surface changed.
4. Future release bumps: `pnpm run release:dsh <version>` (creates the release commit); this fork tags GitHub releases as `v<version>`. DMG uploads go to GitHub Releases, not git.
5. Upload future changes to `origin`; never push to `upstream`. Never request a GitHub token in chat.

## Working rules

- Data root `~/.hibot` (override `HIBOT_HOME`); appId `com.hibot.desktop`.
- Packaging (npm registry was flaky): `env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS DSH_DESKTOP_NPM_REGISTRY=https://registry.npmmirror.com pnpm run package:desktop:mac:arm64:unsigned`. The runtime smoke needs PTY creation; if the agent sandbox blocks `posix_openpt`, retry with full host access rather than disabling the smoke.
- Tests: `env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS pnpm exec vitest run <targets>`.
- GitHub CLI stores its token in macOS Keychain. The agent workspace-write sandbox cannot read Keychain and reports `gh auth status` as invalid; run `gh auth status`, `git push`, and `gh release` with full host access. Never ask for the token in chat.
- Read only targeted ranges, pipe command output through `tail`/`head`, and run only the tests/builds the change needs.

## Token economy

- Long conversation history is the main cost. Start each new milestone in a **fresh session** whose first message is:
  `Read dsh-app/HANDOFF.md and continue; give conclusions first, do not replay history.`
- To continue in the same session, update this file first, then run `/compact` from the input box.
- One task per session; refer to commits and files instead of pasting old reports; keep replies short.
