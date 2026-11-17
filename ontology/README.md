# ontology — 企业知识层（随产品发布的域定义）

本体不是业务事实库：项目、任务、反馈与审批的事实层在 `@ea/host` 的数据目录里
（`projects` / `tasks` / `feed` / `approvals`）。本体只承载"公司里有什么"——
客户、员工、团队、术语与关系，供 Bot 查询与动作门禁使用。

## 目录

```
ontology/domains/<domain>/
  manifest.yaml    域清单：id / label / description / version / status / owner
  objects.yaml     对象与字段（string / number / boolean / date / enum / ref）
  relations.yaml   关系：from / to / cardinality / field 或 inverseField
  actions.yaml     动作：kind / risk / object / connector(mock) / params
  policies.yaml    策略：defaultDecision + 规则（deny > require_approval > allow）
  glossary.yaml    术语表
  seed.jsonl       初始实例（JSON Lines：id / type / data）
```

引用校验：`ref` 字段必须指向已有对象；`many-to-one` / `one-to-one` 关系必须在
`from` 上声明 `field`，`one-to-many` 必须在 `to` 上声明 `inverseField`，且该字段
必须是指向对端的 `ref`。

## 自动发布与生效

- 启动时把**源 schema 的行为指纹**（对象、关系、动作、策略、术语 + manifest 的描述字段）
  与已发布快照比较；不同则自动发布新版本（`vN`，版本指针 +1）并写审计
  `ontology.autopublish`。发布失败只记日志，继续使用旧快照，不阻塞启动。
- 发布产物：`<dataDir>/ontology/domains/<domain>/v<N>/`（schema.json + 源文件快照），
  指针：`current.json`。实例：`<dataDir>/ontology/instances/<domain>.jsonl`。
- 种子：数据目录首次初始化时写入；之后只补缺失的 id（软删除的记录不复活），
  因此新增对象类型的示例数据会随产品升级自动出现。

## 导入公司数据

`POST /api/ontology/:domain/instances/import`，请求体：

```json
{ "records": [ { "type": "Employee", "id": "emp_001", "data": { "name": "张三", "teamId": "team_ops" } } ] }
```

按 `type + id` 覆盖（同批内互相引用可用）；校验必填字段、枚举与 `ref` 指向，
失败逐条返回 `errors`，成功记录照常写入。界面入口：设置 › 企业 › 本体 › 实例导入。

## 新增对象/关系

1. 在 `objects.yaml` 追加对象与字段；在 `relations.yaml` 声明关系并满足上面的
   `field` / `inverseField` 规则。
2. 需要示例数据时补 `seed.jsonl`。
3. 提升 `manifest.version`（可选，仅用于人工阅读；自动发布按行为指纹判断）。
4. 重启 Host 或调用 `POST /api/ontology/<domain>/publish` 让新版本生效。

## 当前域的边界

- `Project` / `Task` / `Deliverable` / `Approval` 只作为示例对象，EA 的项目数据不会
  写入本体（避免双写）；需要项目事实时查询项目 API。
- 组织架构：`Team`（界面上显示为**部门**）通过 `parentId` 形成层级，员工用 `teamId` 归属部门、
  `managerId` 指向直属上级，`responsibilities` 记录岗位职责。组织数据**不预加载**：主 Bot 只在人员管理、
  工作分配、判断该找谁时调用 `org_directory`（可按部门/关键词过滤），平时不进入上下文。设置 › 本体 › 数据 里以关系图展示部门/员工，并提供「＋部门」「＋员工」
  快速录入与「下载导入模板」；模板用同样的 `type/id/data` 结构，可直接走实例导入接口。
- 多用户权限、跨项目关系图不在本轮范围；`policies.yaml` 的 deny 规则仍然优先，
  Bot 的审批策略只能调整"需要审批的风险下限"。
