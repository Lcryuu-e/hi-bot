# AI 共创：真实文档与模型接入

## 入口与组成

文档预览右上角的「AI 共创」由 `packages/ea/ui/src/client/documents/DocCoeditAction.tsx` 注册到 `sidebar.right.tab.document.actions`。它只作用于当前预览文档；保存返回后同一按钮变为「继续共创」。

共创界面是 `apps/web/public/previews/ai-coedit/index.html`，在产品里只接受 `?embed=1&path=...&sessionId=...`；非嵌入访问会显示错误。界面随 Web 构建复制到 `apps/web/dist`，没有独立构建步骤。

## Host API

`packages/ea/host/src/services/document-coedit.ts` 负责文件绑定、解析、转换与原子写入；`packages/ea/host/src/api.ts` 暴露四个接口。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/enterprise/api/documents/load` | 读取真实文件，返回编辑器模型、版本、项目/任务和产出 Bot |
| POST | `/enterprise/api/documents/save` | 按文件版本 CAS 保存，版本不一致返回 409 |
| POST | `/enterprise/api/documents/ai` | 用产出 Bot 的 provider/model 改写选中文字；`mode=mark` 时只返回应标注的关键词列表 |
| POST | `/enterprise/api/documents/complete` | 写一条完成摘要并通知项目主 Bot |

文件绑定先查任务产物（`task.assigneeBotId`）和委派产物（`delegation.botId`）；未登记的文件必须在当前预览会话工作区内，并通过会话链接取得产出 Bot。没有可识别的产出 Bot 时，界面要求用户明确选择，不默认使用项目主 Bot。

## 身份、上下文与记忆

模型调用读取 Bot 的 `persona`、`profile`、Bot 记忆快照、项目共享记忆和任务书，并以该 Bot 配置的 provider/model 调用 `ctx.llm`。客户端不保存或发送模型密钥。

完成时只写一条 `artifact` 摘要到项目共享记忆，并在项目主 Bot 会话里写一条交付交接记录；个人委派产物写给父会话。主 Bot 的跨项目私有记忆、Bot profile 和项目决策不会被自动修改。

保存使用文件版本校验；外部修改会让下一次保存返回 409，避免覆盖。

## 文档记忆与局部上下文

首次 AI 改写会把当前编辑区全文发给 Host，生成一份供本轮共创复用的文档记忆（`documentBrief`），内容覆盖主题、受众、目的、语气/文体、关键术语、核心事实与约束和章节主题。后续请求不再携带全文，只回传这份文档记忆、实时标题层级或工作表字段、当前选区所在段落及相邻内容，以及产出 Bot 的人设、Bot 记忆和项目共享记忆。

首次改写先读取全文生成文档记忆，再执行改写；后续每次改写只做一次模型调用，返回改写后的选区正文。不存在逐次改写前的独立分析调用，界面也不再展示修改依据。全文只在首次建立文档记忆时读取一次，后续每次改写的上下文大小保持局部化。

用户说「结合全文」「保持全文方向和目标」时，这属于上下文要求，不触发整篇改写保护；模型通过文档记忆、大纲和当前段落上下文保持一致。明确的「全文润色」仍走整篇保护提示。

当指令是「找出/标出重点词汇或关键词」且不含改写、润色等词时，编辑器按标注任务处理：模型只返回原文中存在的 2–6 个关键词或短语，Host 检查每个词确实在选区中、不是整段、并限制数量与总长度，编辑器只给这些词加标记，不替换正文。Word 使用原生高亮（Word highlight），重新打开再保存仍会保留；Markdown 不支持高亮，改用加粗并提示。修改记录列出已标注的词，可回撤。保存返回后会刷新原生文档预览；Excel 预览在新工作簿字节到达时重新挂载表格。Excel 保存时同时写入编辑器计算出的公式结果（保留公式本身），原生预览可直接显示缓存值。

## 格式转换与边界

Markdown 用 `marked` 读取并转成安全 HTML，再用 `turndown` 和 GFM 写回。编辑界面只提供标准 Markdown 可表达的格式；字体、字号、缩进、行距和颜色不会写入 `.md`，通过 AI 设置时会提示改用 Word。

Word 用 `mammoth` 读取成可编辑 HTML，再用 `html-to-docx` 写回真实 `.docx`。读取会丢失原有页眉页脚、复杂版式和部分直接格式，写回后的版式以当前编辑内容为准；Word 原生高亮会读入为 `<mark>` 并在写回时保留。图片若被 mammoth 内嵌为 data URL 会保留，但不保证还原原有 Word 主题与全部样式。

Excel 用 `exceljs` 编辑首个工作表，其余工作表、未修改的单元格、公式、合并、样式和数字格式保留在原工作簿中。单表上限为 500 行 × 100 列，超出会返回明确错误。AI 改写单元格文字；公式、合并和数字格式等结构化操作由确定性规则生成。

## 验证归属

Host 行为由 `packages/ea/host/tests/document-coedit.spec.ts` 覆盖；文档界面与真实文件的手工验证记录在 `HANDOFF.md`。
