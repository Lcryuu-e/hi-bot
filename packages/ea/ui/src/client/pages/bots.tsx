/** 机器人页：Bot 卡片、状态、个人对话入口、任务与资料/配置。 */
import { useMemo, useState, type ReactNode } from 'react';
import type { Bot, BotCreate, BotPatch, Project, Task } from '@ea/shared';
import { botsApi, projectsApi } from '../api.ts';
import {
  openBotConversation,
  relativeTime,
  shortId,
  useApiData,
  useDsh,
  useMutate,
} from '../data.ts';
import { mockBots, mockProjects, mockTasks } from '../mock.ts';
import { useToast } from '../toast.ts';
import {
  ApprovalPolicyBadge,
  Avatar,
  Badge,
  BotKindBadge,
  Card,
  Checkbox,
  DegradedBanner,
  Drawer,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  KVList,
  LoadingBlock,
  MetaDot,
  Modal,
  Page,
  PageHeader,
  SearchInput,
  Select,
  TaskStatusBadge,
  TextArea,
  TextInput,
  Tabs,
  TimeAgo,
} from '../components.ts';
import { TaskDetailContent } from '../task-detail.ts';
import { BotsIcon, PlusIcon, RefreshIcon, SendIcon } from '../icons.ts';

interface AssignedTask {
  task: Task;
  project: Project;
}

async function loadAssignedTasks(): Promise<AssignedTask[]> {
  const projects = await projectsApi.list();
  const groups = await Promise.all(
    projects.map(async (project) => {
      const tasks = await projectsApi.tasks(project.id);
      return tasks.map((task) => ({ task, project }));
    }),
  );
  return groups.flat();
}

function mockAssignedTasks(): AssignedTask[] {
  return mockProjects.flatMap((project) =>
    (mockTasks[project.id] ?? []).map((task) => ({ task, project })),
  );
}

const EMPTY_BOT: BotCreate = {
  name: '',
  kind: 'worker',
  role: '',
  persona: '',
  model: { provider: 'deepseek-account', model: 'deepseek-flash' },
  toolPolicy: { allow: '*', deny: [] },
  knowledgeScopes: [],
  approvalPolicy: 'inherit',
  maxStepsPerTask: 40,
  enabled: true,
};

export function BotsPanel(): ReactNode {
  const toast = useToast();
  const ctx = useDsh();
  const botsRes = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 5_000, pollMs: 30_000 });
  const tasksRes = useApiData<AssignedTask[]>('bots:assigned-tasks', loadAssignedTasks, {
    mock: mockAssignedTasks,
    cacheMs: 8_000,
    pollMs: 20_000,
  });
  const [query, setQuery] = useState('');
  const [detailBot, setDetailBot] = useState<Bot | null>(null);
  const [taskDetail, setTaskDetail] = useState<AssignedTask | null>(null);
  const [creating, setCreating] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const bots = botsRes.data ?? [];
  const assigned = tasksRes.data ?? [];

  const filteredBots = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return bots;
    return bots.filter(
      (bot) =>
        bot.name.toLowerCase().includes(keyword) ||
        bot.role.toLowerCase().includes(keyword) ||
        bot.kind.toLowerCase().includes(keyword),
    );
  }, [bots, query]);

  const openConversation = async (bot: Bot) => {
    setOpeningId(bot.id);
    const result = await openBotConversation(ctx, bot.id, botsApi);
    setOpeningId(null);
    if (!result.ok) {
      toast.push('err', result.message);
      return;
    }
    toast.push('ok', `已打开「${bot.name}」的个人会话`);
  };

  const refreshAll = () => {
    botsRes.refresh();
    tasksRes.refresh();
  };

  return (
    <Page>
      <PageHeader
        title="机器人"
        subtitle="每个 Bot 有独立身份和专属会话。项目内由主 Bot 统一承接用户消息，工作 Bot 在任务节点发阶段反馈并直接显示在项目时间线里。"
        actions={
          <>
            <HealthPill />
            <button className="ea-btn" onClick={refreshAll} disabled={botsRes.loading}>
              <RefreshIcon size={14} /> 刷新
            </button>
            <button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}>
              <PlusIcon size={14} /> 新建 Bot
            </button>
          </>
        }
      />

      {botsRes.degraded ? <DegradedBanner error={botsRes.error} what="机器人" /> : null}
      {botsRes.error && !botsRes.degraded ? <ErrorBanner message={botsRes.error} onRetry={botsRes.refresh} /> : null}

      <div className="ea-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="搜索机器人名称或岗位" />
        <span className="ea-muted">{filteredBots.length} 个 Bot，{filteredBots.filter((bot) => bot.enabled).length} 个已启用</span>
      </div>

      {botsRes.loading && bots.length === 0 ? (
        <LoadingBlock label="加载机器人…" />
      ) : filteredBots.length === 0 ? (
        <EmptyState
          icon={<BotsIcon size={28} />}
          title={query ? '没有匹配的机器人' : '还没有机器人'}
          description={query ? '换个关键词试试。' : '首次启动会 seed 主 Bot「项目主管」与工作 Bot「研究员」「执行工程师」；也可以手动新建。'}
          action={<button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}>新建 Bot</button>}
        />
      ) : (
        <div className="ea-grid ea-grid-3 ea-bot-grid">
          {filteredBots.map((bot) => (
            <BotCard
              key={bot.id}
              bot={bot}
              taskCount={assigned.filter((item) => item.task.assigneeBotId === bot.id && item.task.status !== 'done' && item.task.status !== 'cancelled').length}
              opening={openingId === bot.id}
              onOpenConversation={() => void openConversation(bot)}
              onDetail={() => setDetailBot(bot)}
            />
          ))}
        </div>
      )}

      <section className="ea-section">
        <div className="ea-section-head">
          <h2 className="ea-section-title">Bot 任务</h2>
          <span className="ea-section-extra">
            {tasksRes.loading ? '同步中…' : `${assigned.filter((item) => item.task.status === 'running' || item.task.status === 'waiting_input' || item.task.status === 'review').length} 个进行中任务`}
          </span>
        </div>
        {tasksRes.degraded ? <DegradedBanner error={tasksRes.error} what="任务列表" /> : null}
        {tasksRes.loading && assigned.length === 0 ? (
          <LoadingBlock label="加载任务…" rows={2} />
        ) : assigned.length === 0 ? (
          <EmptyState title="暂无 Bot 任务" description="在项目里创建任务并指派给 Bot 后，会出现在这里。" />
        ) : (
          <div className="ea-table-wrap">
            <table className="ea-table">
              <thead>
                <tr>
                  <th>任务</th>
                  <th>项目</th>
                  <th>负责人</th>
                  <th>状态</th>
                  <th>进度</th>
                  <th>更新</th>
                </tr>
              </thead>
              <tbody>
                {assigned
                  .slice()
                  .sort((left, right) => Date.parse(right.task.updatedAt) - Date.parse(left.task.updatedAt))
                  .map(({ task, project }) => {
                    const owner = bots.find((bot) => bot.id === task.assigneeBotId);
                    return (
                      <tr key={task.id} onClick={() => setTaskDetail({ task, project })} className="ea-row-clickable">
                        <td>
                          <div className="ea-table-title">{task.title}</div>
                          <div className="ea-table-sub ea-mono">{shortId(task.id)}</div>
                        </td>
                        <td>{project.name}</td>
                        <td>{owner ? owner.name : <span className="ea-muted">未指派</span>}</td>
                        <td><TaskStatusBadge status={task.status} /></td>
                        <td className="ea-muted">{task.status === 'done' ? '—' : `${task.reworkCount}/${task.maxRework} 返工`}</td>
                        <td><TimeAgo iso={task.updatedAt} /></td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detailBot ? (
        <BotDetailModal
          bot={detailBot}
          assigned={assigned}
          onClose={() => setDetailBot(null)}
          onOpenConversation={() => void openConversation(detailBot)}
          onChanged={() => {
            botsRes.refresh();
            setDetailBot(null);
          }}
        />
      ) : null}

      <Drawer
        open={taskDetail !== null}
        title={taskDetail?.task.title ?? '任务详情'}
        subtitle={taskDetail ? `${taskDetail.project.name} · 只读视图（控制操作在项目 → 任务中）` : undefined}
        onClose={() => setTaskDetail(null)}
      >
        {taskDetail ? (
          <TaskDetailContent
            task={taskDetail.task}
            project={taskDetail.project}
            members={bots.map((bot) => ({ id: bot.id, name: bot.name, kind: bot.kind }))}
            feedbacks={[]}
            readOnly
            onRefresh={() => tasksRes.refresh()}
          />
        ) : null}
      </Drawer>

      <NewBotModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          toast.push('ok', 'Bot 已创建');
          botsRes.refresh();
        }}
        onError={(message) => toast.push('err', message)}
      />
    </Page>
  );
}

function BotCard({
  bot,
  taskCount,
  opening,
  onOpenConversation,
  onDetail,
}: {
  bot: Bot;
  taskCount: number;
  opening: boolean;
  onOpenConversation: () => void;
  onDetail: () => void;
}): ReactNode {
  return (
    <article className={`ea-card ea-bot-card${bot.enabled ? '' : ' ea-card-disabled'}`}>
      <div className="ea-card-head">
        <Avatar name={bot.name} label={bot.avatar} kind={bot.kind} size="lg" />
        <div className="ea-card-head-main">
          <div className="ea-name-row">
            <h2 className="ea-name">{bot.name}</h2>
            <BotKindBadge kind={bot.kind} />
            {!bot.enabled ? <Badge tone="muted">已停用</Badge> : null}
          </div>
          <p className="ea-role">{bot.role}</p>
        </div>
      </div>
      <p className="ea-bot-persona">{bot.persona}</p>
      <div className="ea-meta">
        <Badge tone="default">{bot.model.model}</Badge>
        <ApprovalPolicyBadge policy={bot.approvalPolicy} />
        <Badge tone="muted">{taskCount} 个进行中任务</Badge>
        {bot.toolPolicy.allow === '*' ? <Badge tone="info">全部工具</Badge> : <Badge tone="info">{bot.toolPolicy.allow.length} 项工具白名单</Badge>}
      </div>
      <div className="ea-card-actions">
        <button className="ea-btn ea-btn-primary" onClick={onOpenConversation} disabled={opening}>
          <SendIcon size={13} /> {opening ? '打开中…' : '打开个人对话'}
        </button>
        <button className="ea-btn" onClick={onDetail}>资料 / 配置</button>
      </div>
    </article>
  );
}

function BotDetailModal({
  bot,
  assigned,
  onClose,
  onOpenConversation,
  onChanged,
}: {
  bot: Bot;
  assigned: AssignedTask[];
  onClose: () => void;
  onOpenConversation: () => void;
  onChanged: () => void;
}): ReactNode {
  const [tab, setTab] = useState('profile');
  const botTasks = assigned.filter((item) => item.task.assigneeBotId === bot.id);

  return (
    <Modal open title={`${bot.name} · 机器人资料`} subtitle={bot.role} onClose={onClose} width={720}>
      <Tabs
        tabs={[
          { key: 'profile', label: '资料' },
          { key: 'tasks', label: '任务', badge: botTasks.length || undefined },
          { key: 'config', label: '配置' },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'profile' ? (
        <div className="ea-modal-section">
          <KVList
            items={[
              { key: 'id', label: 'Bot ID', value: bot.id, mono: true },
              { key: 'kind', label: '类型', value: bot.kind === 'lead' ? '主 Bot（项目主管）' : '工作 Bot' },
              { key: 'enabled', label: '状态', value: bot.enabled ? '已启用' : '已停用' },
              { key: 'role', label: '岗位', value: bot.role },
              { key: 'model', label: '模型', value: `${bot.model.provider} / ${bot.model.model}${bot.model.reasoningEffort ? ` / ${bot.model.reasoningEffort}` : ''}` },
              { key: 'approval', label: '审批策略', value: <ApprovalPolicyBadge policy={bot.approvalPolicy} /> },
              { key: 'steps', label: '单任务步数上限', value: String(bot.maxStepsPerTask) },
              { key: 'knowledge', label: '知识范围', value: bot.knowledgeScopes.length === 0 ? '—' : bot.knowledgeScopes.map((scope) => <span className="ea-chip" key={scope}>{scope}</span>) },
              { key: 'tools', label: '工具白名单', value: bot.toolPolicy.allow === '*' ? '全部可见工具（受 DSH 与岗位限制）' : bot.toolPolicy.allow.join('、') },
              { key: 'deny', label: '工具黑名单', value: bot.toolPolicy.deny.length === 0 ? '—' : bot.toolPolicy.deny.join('、') },
              { key: 'created', label: '创建', value: relativeTime(bot.createdAt) },
            ]}
          />
          <section className="ea-task-section">
            <h3 className="ea-task-section-title">Persona</h3>
            <div className="ea-pre-wrap ea-persona-block">{bot.persona}</div>
          </section>
          <div className="ea-card-actions">
            <button className="ea-btn ea-btn-primary" onClick={onOpenConversation}>
              <SendIcon size={13} /> 打开个人对话
            </button>
          </div>
        </div>
      ) : null}
      {tab === 'tasks' ? (
        <div className="ea-modal-section">
          {botTasks.length === 0 ? (
            <EmptyState title="暂无任务" description="在项目中创建任务并指派给该 Bot 后，会出现在这里。" />
          ) : (
            <div className="ea-list">
              {botTasks.map(({ task, project }) => (
                <div className="ea-row" key={task.id}>
                  <div>
                    <div className="ea-row-title">{task.title}</div>
                    <div className="ea-row-sub">
                      {project.name} <MetaDot /> 更新 <TimeAgo iso={task.updatedAt} />
                    </div>
                  </div>
                  <TaskStatusBadge status={task.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
      {tab === 'config' ? (
        <BotConfigForm
          key={bot.id}
          bot={bot}
          onSaved={onChanged}
        />
      ) : null}
    </Modal>
  );
}

function toLines(values: string[]): string {
  return values.join('\n');
}

function fromLines(value: string): string[] {
  return value.split('\n').map((line) => line.trim()).filter(Boolean);
}

function BotConfigForm({ bot, onSaved }: { bot: Bot; onSaved: () => void }): ReactNode {
  const toast = useToast();
  const { pending, run } = useMutate();
  const [name, setName] = useState(bot.name);
  const [role, setRole] = useState(bot.role);
  const [persona, setPersona] = useState(bot.persona);
  const [provider, setProvider] = useState(bot.model.provider);
  const [model, setModel] = useState(bot.model.model);
  const [reasoning, setReasoning] = useState(bot.model.reasoningEffort ?? '');
  const [policyMode, setPolicyMode] = useState<'all' | 'allowlist'>(bot.toolPolicy.allow === '*' ? 'all' : 'allowlist');
  const [allowList, setAllowList] = useState(bot.toolPolicy.allow === '*' ? '' : toLines(bot.toolPolicy.allow));
  const [denyList, setDenyList] = useState(toLines(bot.toolPolicy.deny));
  const [approvalPolicy, setApprovalPolicy] = useState(bot.approvalPolicy);
  const [maxSteps, setMaxSteps] = useState(String(bot.maxStepsPerTask));
  const [enabled, setEnabled] = useState(bot.enabled);

  const save = () =>
    run('save', () => {
      const patch: BotPatch = {
        name: name.trim(),
        role: role.trim(),
        persona: persona.trim(),
        model: { provider: provider.trim(), model: model.trim(), ...(reasoning.trim() ? { reasoningEffort: reasoning.trim() } : {}) },
        toolPolicy: policyMode === 'all' ? { allow: '*', deny: fromLines(denyList) } : { allow: fromLines(allowList), deny: fromLines(denyList) },
        approvalPolicy,
        maxStepsPerTask: Number.parseInt(maxSteps, 10) || 40,
        enabled,
      };
      return botsApi.patch(bot.id, patch);
    }, {
      onSuccess: () => {
        toast.push('ok', 'Bot 配置已保存');
        onSaved();
      },
      onError: (message) => toast.push('err', message),
    });

  return (
    <div className="ea-modal-section ea-form">
      <div className="ea-form-grid">
        <Field label="名称" required>
          <TextInput value={name} onChange={setName} />
        </Field>
        <Field label="岗位" required>
          <TextInput value={role} onChange={setRole} />
        </Field>
      </div>
      <Field label="Persona" required hint="决定 Bot 的自我认知与做事方式，会注入到会话 setup。">
        <TextArea value={persona} onChange={setPersona} rows={5} />
      </Field>
      <div className="ea-form-grid">
        <Field label="Provider">
          <TextInput value={provider} onChange={setProvider} />
        </Field>
        <Field label="模型">
          <TextInput value={model} onChange={setModel} />
        </Field>
      </div>
      <div className="ea-form-grid">
        <Field label="推理档位">
          <TextInput value={reasoning} onChange={setReasoning} placeholder="如 high / medium，可留空" />
        </Field>
        <Field label="审批策略">
          <Select
            value={approvalPolicy}
            onChange={(value) => setApprovalPolicy(value as Bot['approvalPolicy'])}
            options={[
              { value: 'inherit', label: '继承项目策略' },
              { value: 'strict', label: '严格：中风险也要审批' },
              { value: 'auto', label: '自动：低中风险直接执行' },
            ]}
          />
        </Field>
      </div>
      <div className="ea-form-grid">
        <Field label="工具策略">
          <Select
            value={policyMode}
            onChange={(value) => setPolicyMode(value as 'all' | 'allowlist')}
            options={[
              { value: 'all', label: '全部可见工具（再应用岗位限制）' },
              { value: 'allowlist', label: '仅白名单工具' },
            ]}
          />
        </Field>
        <Field label="单任务步数上限">
          <TextInput value={maxSteps} onChange={setMaxSteps} type="number" />
        </Field>
      </div>
      {policyMode === 'allowlist' ? (
        <Field label="工具白名单（每行一个工具名）">
          <TextArea value={allowList} onChange={setAllowList} rows={5} />
        </Field>
      ) : null}
      <Field label="工具黑名单（每行一个工具名）">
        <TextArea value={denyList} onChange={setDenyList} rows={3} placeholder="如 subagent、terminal" />
      </Field>
      <Checkbox checked={enabled} onChange={setEnabled} label="启用该 Bot（停用后不再接收新任务）" />
      <div className="ea-control-actions">
        <button className="ea-btn ea-btn-primary" onClick={() => void save()} disabled={!name.trim() || !role.trim() || pending === 'save'}>
          {pending === 'save' ? '保存中…' : '保存配置'}
        </button>
      </div>
    </div>
  );
}

function NewBotModal({ open, onClose, onCreated, onError }: { open: boolean; onClose: () => void; onCreated: () => void; onError: (message: string) => void }): ReactNode {
  const { pending, run } = useMutate();
  const [form, setForm] = useState<BotCreate>({ ...EMPTY_BOT });
  const [error, setError] = useState<string | undefined>();
  const set = <K extends keyof BotCreate>(key: K, value: BotCreate[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = () =>
    run('create', () => botsApi.create(form), {
      onSuccess: onCreated,
      onError: (message) => {
        setError(message);
        onError(message);
      },
    });

  return (
    <Modal
      open={open}
      title="新建 Bot"
      subtitle="企业里通常由管理员配置；主 Bot 只允许有一个。"
      onClose={onClose}
      width={640}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={() => void submit()} disabled={!form.name || !form.role || !form.persona || pending === 'create'}>
            {pending === 'create' ? '创建中…' : '创建 Bot'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <div className="ea-form-grid">
          <Field label="名称" required>
            <TextInput value={form.name} onChange={(value) => set('name', value)} placeholder="如：数据分析师" />
          </Field>
          <Field label="类型">
            <Select
              value={form.kind}
              onChange={(value) => set('kind', value as Bot['kind'])}
              options={[
                { value: 'worker', label: '工作 Bot' },
                { value: 'lead', label: '主 Bot' },
              ]}
            />
          </Field>
        </div>
        <Field label="岗位" required>
          <TextInput value={form.role} onChange={(value) => set('role', value)} placeholder="如：工作 Bot · 数据分析 / 报表" />
        </Field>
        <Field label="Persona" required>
          <TextArea value={form.persona} onChange={(value) => set('persona', value)} rows={4} placeholder="描述这个 Bot 的职责、边界与做事方式" />
        </Field>
        <div className="ea-form-grid">
          <Field label="Provider">
            <TextInput value={form.model.provider} onChange={(value) => set('model', { ...form.model, provider: value })} />
          </Field>
          <Field label="模型">
            <TextInput value={form.model.model} onChange={(value) => set('model', { ...form.model, model: value })} />
          </Field>
        </div>
        <div className="ea-form-grid">
          <Field label="审批策略">
            <Select
              value={form.approvalPolicy ?? 'inherit'}
              onChange={(value) => set('approvalPolicy', value as Bot['approvalPolicy'])}
              options={[
                { value: 'inherit', label: '继承项目策略' },
                { value: 'strict', label: '严格' },
                { value: 'auto', label: '自动' },
              ]}
            />
          </Field>
          <Field label="单任务步数上限">
            <TextInput value={String(form.maxStepsPerTask ?? 40)} onChange={(value) => set('maxStepsPerTask', Number.parseInt(value, 10) || 40)} type="number" />
          </Field>
        </div>
        {error ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
