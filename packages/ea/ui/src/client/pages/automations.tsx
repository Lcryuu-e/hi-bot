/** 自动化页：企业触发器列表、启停、立即运行与运行结果。 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Bot, Project, Trigger, TriggerAction, TriggerType } from '@ea/shared';
import { botsApi, projectsApi, triggersApi } from '../api.ts';
import { relativeTime, useApiData, useMutate } from '../data.ts';
import { mockBots, mockProjects, mockTriggers } from '../mock.ts';
import { useToast } from '../toast.ts';
import {
  Badge,
  CodeBlock,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  LoadingBlock,
  Modal,
  Page,
  PageHeader,
  Select,
  TextArea,
  TextInput,
  TimeAgo,
  TriggerTypeBadge,
} from '../components.ts';
import { AutomationsIcon, EditIcon, PlayIcon, PlusIcon, RefreshIcon } from '../icons.ts';

const ACTION_LABEL: Record<string, string> = {
  create_task: '创建任务',
  wake_bot: '唤醒 Bot',
  run_action: '运行本体动作',
  notify: '发送通知',
};

function actionSummary(trigger: Trigger): string {
  const action = trigger.action;
  const parts: string[] = [ACTION_LABEL[action.kind] ?? action.kind];
  if (action.title) parts.push(`「${action.title}」`);
  if (action.prompt) parts.push(`指令：${action.prompt.slice(0, 60)}${action.prompt.length > 60 ? '…' : ''}`);
  if (action.ontologyAction) parts.push(`动作：${action.ontologyAction}`);
  return parts.join(' · ');
}

export function AutomationsPanel(): ReactNode {
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Trigger | null>(null);
  const [runResult, setRunResult] = useState<{ trigger: Trigger; result: unknown } | null>(null);

  const triggers = useApiData<Trigger[]>('triggers', triggersApi.list, { mock: mockTriggers, cacheMs: 5_000, pollMs: 15_000 });
  const projects = useApiData<Project[]>('projects', projectsApi.list, { mock: mockProjects, cacheMs: 20_000 });
  const bots = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 20_000 });
  const { pending, run } = useMutate();

  const projectName = (id?: string) => projects.data?.find((project) => project.id === id)?.name ?? id;
  const botName = (id?: string) => bots.data?.find((bot) => bot.id === id)?.name ?? id;

  const toggle = (trigger: Trigger) =>
    run(`toggle-${trigger.id}`, () => triggersApi.patch(trigger.id, { enabled: !trigger.enabled }), {
      onSuccess: (updated) => {
        triggers.setData((current) => (current ?? []).map((item) => item.id === updated.id ? updated : item));
        toast.push('ok', updated.enabled ? `触发器「${updated.name}」已启用` : `触发器「${updated.name}」已停用`);
      },
      onError: (message) => toast.push('err', message),
    });

  const runNow = (trigger: Trigger) =>
    run(`run-${trigger.id}`, () => triggersApi.run(trigger.id), {
      onSuccess: (result) => {
        setRunResult({ trigger, result });
        triggers.refresh();
        toast.push('ok', '触发器已运行');
      },
      onError: (message) => {
        toast.push('err', message);
        setRunResult({ trigger, result: { ok: false, error: message } });
      },
    });

  return (
    <Page>
      <PageHeader
        title="自动化"
        subtitle="企业触发器：按 cron / 事件 / webhook 触发立项、派活、唤醒 Bot 或执行本体动作。与 DSH 原生「自动化任务」独立，这里面向项目协作。"
        actions={
          <>
            <HealthPill />
            <button className="ea-btn" onClick={triggers.refresh} disabled={triggers.loading}><RefreshIcon size={14} /> 刷新</button>
            <button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}><PlusIcon size={14} /> 新建触发器</button>
          </>
        }
      />

      {triggers.degraded ? <DegradedBanner error={triggers.error} what="触发器" /> : null}
      {triggers.error && !triggers.degraded ? <ErrorBanner message={triggers.error} onRetry={triggers.refresh} /> : null}

      <div className="ea-approval-summary">
        <div className="ea-stat">
          <div className="ea-stat-label">触发器总数</div>
          <div className="ea-stat-value">{triggers.data?.length ?? 0}</div>
          <div className="ea-stat-sub">cron / event / webhook / manual</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">已启用</div>
          <div className="ea-stat-value">{(triggers.data ?? []).filter((trigger) => trigger.enabled).length}</div>
          <div className="ea-stat-sub">停用后不再自动触发</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">最近运行</div>
          <div className="ea-stat-value ea-stat-value-sm">
            {relativeTime((triggers.data ?? []).map((trigger) => trigger.lastRunAt).filter(Boolean).sort().pop() ?? undefined)}
          </div>
          <div className="ea-stat-sub">运行结果会写入 lastResult 与审计</div>
        </div>
      </div>

      {triggers.loading && (triggers.data ?? []).length === 0 ? (
        <LoadingBlock label="加载触发器…" />
      ) : (triggers.data ?? []).length === 0 ? (
        <EmptyState
          icon={<AutomationsIcon size={28} />}
          title="还没有自动化"
          description="创建一个定时触发器，让项目主管在固定时间汇总进展；或监听任务完成事件自动提醒验收。"
          action={<button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}><PlusIcon size={14} /> 新建触发器</button>}
        />
      ) : (
        <div className="ea-trigger-list">
          {(triggers.data ?? []).map((trigger) => (
            <article className="ea-card ea-trigger-card" key={trigger.id}>
              <header className="ea-trigger-head">
                <div className="ea-trigger-title">
                  <h2 className="ea-name">{trigger.name}</h2>
                  <div className="ea-chip-row">
                    <TriggerTypeBadge type={trigger.type} />
                    <Badge tone="default">{trigger.scope === 'project' ? '项目级' : trigger.scope === 'bot' ? 'Bot 级' : '组织级'}</Badge>
                    {trigger.enabled ? <Badge tone="ok">已启用</Badge> : <Badge tone="muted">已停用</Badge>}
                    {trigger.projectId ? <Badge tone="info">{projectName(trigger.projectId)}</Badge> : null}
                    {trigger.botId ? <Badge tone="purple">{botName(trigger.botId)}</Badge> : null}
                  </div>
                </div>
                <div className="ea-actions">
                  <button className="ea-btn ea-btn-sm" onClick={() => toggle(trigger)} disabled={pending === `toggle-${trigger.id}` || triggers.degraded}>
                    {trigger.enabled ? '停用' : '启用'}
                  </button>
                  <button className="ea-btn ea-btn-sm" onClick={() => runNow(trigger)} disabled={pending === `run-${trigger.id}` || triggers.degraded} title="立即运行">
                    <PlayIcon size={12} /> {pending === `run-${trigger.id}` ? '运行中…' : '立即运行'}
                  </button>
                  <button className="ea-btn ea-btn-sm" onClick={() => setEditing(trigger)} disabled={triggers.degraded} title="编辑触发器">
                    <EditIcon size={12} /> 编辑
                  </button>
                </div>
              </header>

              <div className="ea-trigger-grid">
                <div>
                  <div className="ea-stat-label">{trigger.type === 'cron' ? 'Cron 表达式' : trigger.type === 'event' ? '事件名' : '触发条件'}</div>
                  <div className="ea-trigger-expr ea-mono">{trigger.expression || '—'}</div>
                  {trigger.type === 'cron' ? <div className="ea-muted">时区 {trigger.timezone}</div> : null}
                </div>
                <div>
                  <div className="ea-stat-label">动作</div>
                  <div className="ea-trigger-action">{actionSummary(trigger)}</div>
                  <div className="ea-muted">冷却 {trigger.cooldownSeconds}s · 每小时上限 {trigger.maxRunsPerHour} 次</div>
                </div>
                <div>
                  <div className="ea-stat-label">最近运行</div>
                  <div><TimeAgo iso={trigger.lastRunAt} /></div>
                  <div className="ea-muted">{trigger.lastResult ?? '还没有运行记录'}</div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <TriggerFormModal
        open={creating || editing !== null}
        trigger={editing}
        projects={projects.data ?? []}
        bots={bots.data ?? []}
        onClose={() => { setCreating(false); setEditing(null); }}
        onSaved={(message) => {
          setCreating(false);
          setEditing(null);
          toast.push('ok', message);
          triggers.refresh();
        }}
        onError={(message) => toast.push('err', message)}
      />

      <Modal
        open={runResult !== null}
        title="运行结果"
        subtitle={runResult ? `${runResult.trigger.name} · ${runResult.trigger.lastRunAt ? relativeTime(runResult.trigger.lastRunAt) : '刚刚'}` : undefined}
        onClose={() => setRunResult(null)}
        width={620}
        footer={<button className="ea-btn" onClick={() => setRunResult(null)}>关闭</button>}
      >
        <CodeBlock value={runResult?.result ?? {}} maxHeight={420} />
      </Modal>
    </Page>
  );
}

function TriggerFormModal({
  open,
  trigger,
  projects,
  bots,
  onClose,
  onSaved,
  onError,
}: {
  open: boolean;
  trigger: Trigger | null;
  projects: Project[];
  bots: Bot[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}): ReactNode {
  const { pending, run } = useMutate();
  const [name, setName] = useState('');
  const [type, setType] = useState<TriggerType>('cron');
  const [expression, setExpression] = useState('0 9 * * 1-5');
  const [timezone, setTimezone] = useState('Asia/Shanghai');
  const [scope, setScope] = useState<Trigger['scope']>('project');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [botId, setBotId] = useState(bots.find((bot) => bot.kind === 'lead')?.id ?? bots[0]?.id ?? '');
  const [actionKind, setActionKind] = useState<TriggerAction['kind']>('create_task');
  const [actionTitle, setActionTitle] = useState('');
  const [actionPrompt, setActionPrompt] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState<string | undefined>();

  // Reset the form whenever a different trigger is edited (or the modal reopens).
  useEffect(() => {
    if (!open) return;
    setName(trigger?.name ?? '');
    setType(trigger?.type ?? 'cron');
    setExpression(trigger?.expression ?? '0 9 * * 1-5');
    setTimezone(trigger?.timezone ?? 'Asia/Shanghai');
    setScope(trigger?.scope ?? 'project');
    setProjectId(trigger?.projectId ?? projects[0]?.id ?? '');
    setBotId(trigger?.botId ?? bots.find((bot) => bot.kind === 'lead')?.id ?? bots[0]?.id ?? '');
    setActionKind(trigger?.action.kind ?? 'create_task');
    setActionTitle(trigger?.action.title ?? '');
    setActionPrompt(trigger?.action.prompt ?? '');
    setEnabled(trigger?.enabled ?? true);
    setError(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, trigger?.id]);

  const submit = () => {
    const action: TriggerAction = {
      kind: actionKind,
      ...(scope === 'project' && projectId ? { projectId } : {}),
      ...(scope === 'bot' && botId ? { botId } : {}),
      ...(actionTitle.trim() ? { title: actionTitle.trim() } : {}),
      ...(actionPrompt.trim() ? { prompt: actionPrompt.trim() } : {}),
    };
    const payload = {
      name: name.trim(),
      type,
      expression: expression.trim(),
      timezone: timezone.trim(),
      scope,
      projectId: scope === 'project' ? projectId || undefined : undefined,
      botId: scope === 'bot' ? botId || undefined : undefined,
      action,
      enabled,
    };
    run('save', () => trigger ? triggersApi.patch(trigger.id, payload) : triggersApi.create(payload), {
      onSuccess: () => onSaved(trigger ? '触发器已更新' : '触发器已创建'),
      onError: (message) => {
        setError(message);
        onError(message);
      },
    });
  };

  return (
    <Modal
      open={open}
      title={trigger ? '编辑触发器' : '新建触发器'}
      subtitle={trigger ? trigger.id : '触发器由 Host 调度，运行结果写入 lastResult 与审计'}
      onClose={onClose}
      width={660}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={() => void submit()} disabled={!name.trim() || !expression.trim() || pending === 'save'}>
            {pending === 'save' ? '保存中…' : trigger ? '保存触发器' : '创建触发器'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <div className="ea-form-grid">
          <Field label="名称" required>
            <TextInput value={name} onChange={setName} placeholder="如：每日项目进展汇总" />
          </Field>
          <Field label="触发类型">
            <Select
              value={type}
              onChange={(value) => {
                const next = value as TriggerType;
                setType(next);
                setExpression(next === 'cron' ? '0 9 * * 1-5' : next === 'event' ? 'task.completed' : '');
              }}
              options={[
                { value: 'cron', label: 'cron 定时' },
                { value: 'event', label: '事件' },
                { value: 'webhook', label: 'Webhook' },
                { value: 'manual', label: '仅手动' },
              ]}
            />
          </Field>
        </div>
        <div className="ea-form-grid">
          <Field label={type === 'cron' ? 'Cron 表达式' : type === 'event' ? '事件名' : '触发条件'} required>
            <TextInput value={expression} onChange={setExpression} placeholder={type === 'cron' ? '0 18 * * 1-5' : 'task.completed'} />
          </Field>
          <Field label="时区">
            <TextInput value={timezone} onChange={setTimezone} />
          </Field>
        </div>
        <div className="ea-form-grid">
          <Field label="作用域">
            <Select
              value={scope}
              onChange={(value) => setScope(value as Trigger['scope'])}
              options={[
                { value: 'project', label: '项目级' },
                { value: 'bot', label: 'Bot 级' },
                { value: 'org', label: '组织级' },
              ]}
            />
          </Field>
          {scope === 'project' ? (
            <Field label="项目">
              <Select value={projectId} onChange={setProjectId} options={projects.map((project) => ({ value: project.id, label: project.name }))} />
            </Field>
          ) : null}
          {scope === 'bot' ? (
            <Field label="Bot">
              <Select value={botId} onChange={setBotId} options={bots.map((bot) => ({ value: bot.id, label: bot.name }))} />
            </Field>
          ) : null}
        </div>
        <Field label="动作类型">
          <Select
            value={actionKind}
            onChange={(value) => setActionKind(value as TriggerAction['kind'])}
            options={[
              { value: 'create_task', label: '创建任务' },
              { value: 'wake_bot', label: '唤醒 Bot' },
              { value: 'run_action', label: '运行本体动作' },
              { value: 'notify', label: '发送通知' },
            ]}
          />
        </Field>
        <Field label="动作标题（可选）">
          <TextInput value={actionTitle} onChange={setActionTitle} placeholder="如：生成今日项目进展摘要" />
        </Field>
        <Field label="动作指令 / 提示词">
          <TextArea value={actionPrompt} onChange={setActionPrompt} rows={3} placeholder="触发时传给 Bot 或任务的指令" />
        </Field>
        <label className="ea-checkbox">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          <span>创建后立即启用</span>
        </label>
        {error ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
