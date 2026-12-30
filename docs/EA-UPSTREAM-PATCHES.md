# EA 产品 fork：上游改动记录

本仓库是 `deepseek-ai/deepseek-harness` 的产品分支（`ea-app`）。除下列改动外，上游文件保持原样，便于按需 rebase 到新版。

## 唯一改动面

| 文件 | 改动 | 原因 |
|---|---|---|
| `tsconfig.host.json` | 新增 `packages/ea/shared`、`packages/ea/host` 两个 project reference | 让 EA Host 包进入 Host 聚合编译 |
| `tsconfig.client.json` | 新增 `packages/ea/ui` project reference | 让 EA 客户端插件进入 Client 聚合编译 |
| `tsconfig.base.json` | `paths` 增加 `@ea/shared` 映射 | 源码期解析 EA 共享包 |
| `packages/client/ui-commands` | 新增 `commandUi.hide(name)` 菜单隐藏 API 与测试、README | HiBot 用 EA 的 `plan_submit` 做计划，隐藏上游 `/plan` 菜单项；命令本身仍保留 |

新增目录（不动上游）：

- `packages/ea/shared`：领域模型（zod）
- `packages/ea/host`：`@ea/host` bundle（Bot/项目/任务/对话/交接/本体/审批/触发器/API）
- `packages/ea/ui`：`@ea/ui` 客户端插件（侧栏、Bot 页、项目二级页、右侧栏、交接卡片）
- `docs/design/`：设计稿截图

## 合并上游时的步骤

1. `git fetch origin && git rebase origin/master`（或 merge）。
2. 冲突集中在上面的 tsconfig 与 `ui-commands` 的 hide API：保留双方的 references/paths 条目和 hide 能力。
3. `pnpm install`（若上游依赖有变）。
4. `pnpm run build`，再跑 `pnpm --filter @ea/host test`、EA 侧 E2E 与桌面壳冒烟。

## 刻意不改的部分

- 不改 `packages/client/ui-sidebar`、`ui-workspace`、`ui-chat`、`ui-conversation`、`ui-layout`：EA UI 只通过公开 slot 与注册表接入。
- 不改 `packages/bundle/*` 的默认模板：EA bundle 由 profile patch 追加。
- 不改 `packages/util/official-bundles`：桌面 profile 的 bundle 列表由 EA 自己的初始化脚本写入。
