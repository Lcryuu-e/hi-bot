/** 管理后台：Bot 配置、本体查看/校验、审计查询、系统健康。 */
import { useEffect, useState, type ReactNode } from 'react';
import type { AuditEvent, Bot, BotPatch, OntologyDomainSummary, Project } from '@ea/shared';
import { auditApi, botsApi, ontologyApi, projectsApi } from '../api.ts';
import { errorText } from '../api.ts';
import { relativeTime, useApiData, useHostHealth, useMutate } from '../data.ts';
import { mockAudit, mockBots, mockOntologyDomains, mockOntologySchema, mockProjects } from '../mock.ts';
import { useToast } from '../toast.ts';
import {
  ApprovalPolicyBadge,
  Avatar,
  Badge,
  BotKindBadge,
  CodeBlock,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  KVList,
  LoadingBlock,
  Page,
  PageHeader,
  RiskBadge,
  Segmented,
  Select,
  Spinner,
  TaskStatusBadge,
  TextArea,
  TextInput,
  TimeAgo,
} from '../components.ts';
import { AdminIcon, RefreshIcon } from '../icons.ts';

const ENDPOINTS: Array<{ method: string; path: string; label: string }> = [
  { method: 'GET', path: '/api/health', label: '健康检查' },
  { method: 'GET', path: '/api/bots', label: '机器人列表' },
  { method: 'GET', path: '/api/projects', label: '项目列表' },
  { method: 'GET', path: '/api/projects/:id/feed', label: '项目时间线' },
  { method: 'POST', path: '/api/projects/:id/messages', label: '项目消息（唯一入口）' },
  { method: 'GET', path: '/api/projects/:id/memory', label: '项目记忆' },
  { method: 'POST', path: '/api/tasks/:id/interrupt', label: '停止任务' },
  { method: 'POST', path: '/api/tasks/:id/steer', label: '追加指令' },
  { method: 'POST', path: '/api/tasks/:id/revise', label: '修改任务书' },
  { method: 'POST', path: '/api/tasks/:id/reassign', label: '重派任务' },
  { method: 'GET', path: '/api/approvals', label: '审批列表' },
  { method: 'POST', path: '/api/approvals/:id/decide', label: '审批决策' },
  { method: 'GET', path: '/api/ontology', label: '本体域' },
  { method: 'GET', path: '/api/triggers', label: '触发器' },
  { method: 'GET', path: '/api/audit', label: '审计' },
];

const SECTIONS = [
  { key: 'bots', label: 'Bot 配置' },
  { key: 'ontology', label: '本体' },
  { key: 'audit', label: '审计' },
  { key: 'health', label: '健康' },
];

const DECISION_TONE: Record<string, 'ok' | 'danger' | 'warn' | 'info' | 'muted'> = {
  allow: 'ok',
  executed: 'ok',
  deny: 'danger',
  require_approval: 'warn',
  failed: 'danger',
};

export function AdminPanel(): ReactNode {
  const [section, setSection] = useState('bots');
  return (
    <Page>
      <PageHeader
        title="管理后台"
        subtitle="配置 Bot 身份与工具、查看/校验本体、检索审计、检查系统健康。普通用户不需要进入这里。"
        actions={<HealthPill />}
      />
      <Segmented
        items={SECTIONS.map((item) => ({ key: item.key, label: item.label }))}
        value={section}
        onChange={setSection}
      />
      <div className="ea-tab-panel">
        {section === 'bots' ? <BotAdmin /> : null}
        {section === 'ontology' ? <OntologyAdmin /> : null}
        {section === 'audit' ? <AuditAdmin /> : null}
        {section === 'health' ? <HealthAdmin /> : null}
      </div>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* bots                                                                */
/* ------------------------------------------------------------------ */

function BotAdmin(): ReactNode {
  const toast = useToast();
  const bots = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 10_000, pollMs: 30_000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = bots.data ?? [];
  const selected = list.find((bot) => bot.id === selectedId) ?? list[0];

  return (
    <div className="ea-admin-grid">
      <section className="ea-card ea-admin-sidebar">
        <div className="ea-section-head">
          <h2 className="ea-section-title">机器人</h2>
          <span className="ea-section-extra">{list.length}</span>
        </div>
        {bots.loading && list.length === 0 ? <Spinner label="加载…" /> : (
          <div className="ea-admin-bot-list">
            {list.map((bot) => (
              <button
                key={bot.id}
                className={`ea-admin-bot-item${selected?.id === bot.id ? ' ea-admin-bot-active' : ''}`}
                onClick={() => setSelectedId(bot.id)}
              >
                <Avatar name={bot.name} kind={bot.kind} size="sm" />
                <span className="ea-admin-bot-main">
                  <span className="ea-admin-bot-name">{bot.name}</span>
                  <span className="ea-admin-bot-role">{bot.role}</span>
                </span>
                <BotKindBadge kind={bot.kind} />
              </button>
            ))}
          </div>
        )}
        {bots.degraded ? <p className="ea-muted" style={{ marginTop: 10 }}>演示数据</p> : null}
      </section>

      <div className="ea-admin-main">
        {bots.degraded ? <DegradedBanner error={bots.error} what="Bot 配置" /> : null}
        {selected ? (
          <AdminBotForm
            key={selected.id}
            bot={selected}
            onSaved={() => {
              toast.push('ok', 'Bot 配置已保存');
              bots.refresh();
            }}
            onError={(message) => toast.push('err', message)}
          />
        ) : (
          <EmptyState title="没有 Bot" description="等待 Host seed 或到「机器人」页创建。" />
        )}
      </div>
    </div>
  );
}

function AdminBotForm({ bot, onSaved, onError }: { bot: Bot; onSaved: () => void; onError: (message: string) => void }): ReactNode {
  const { pending, run } = useMutate();
  const [name, setName] = useState(bot.name);
  const [role, setRole] = useState(bot.role);
  const [persona, setPersona] = useState(bot.persona);
  const [provider, setProvider] = useState(bot.model.provider);
  const [model, setModel] = useState(bot.model.model);
  const [reasoning, setReasoning] = useState(bot.model.reasoningEffort ?? '');
  const [policyMode, setPolicyMode] = useState<'all' | 'allowlist'>(bot.toolPolicy.allow === '*' ? 'all' : 'allowlist');
  const [allowList, setAllowList] = useState(bot.toolPolicy.allow === '*' ? '' : bot.toolPolicy.allow.join('\n'));
  const [denyList, setDenyList] = useState(bot.toolPolicy.deny.join('\n'));
  const [approvalPolicy, setApprovalPolicy] = useState(bot.approvalPolicy);
  const [maxSteps, setMaxSteps] = useState(String(bot.maxStepsPerTask));
  const [enabled, setEnabled] = useState(bot.enabled);
  const [error, setError] = useState<string | undefined>();

  const save = () =>
    run('save', () => {
      const patch: BotPatch = {
        name: name.trim(),
        role: role.trim(),
        persona: persona.trim(),
        model: { provider: provider.trim(), model: model.trim(), ...(reasoning.trim() ? { reasoningEffort: reasoning.trim() } : {}) },
        toolPolicy: policyMode === 'all'
          ? { allow: '*', deny: denyList.split('\n').map((line) => line.trim()).filter(Boolean) }
          : { allow: allowList.split('\n').map((line) => line.trim()).filter(Boolean), deny: denyList.split('\n').map((line) => line.trim()).filter(Boolean) },
        approvalPolicy,
        maxStepsPerTask: Number.parseInt(maxSteps, 10) || 40,
        enabled,
      };
      return botsApi.patch(bot.id, patch);
    }, {
      onSuccess: () => {
        setError(undefined);
        onSaved();
      },
      onError: (message) => {
        setError(message);
        onError(message);
      },
    });

  return (
    <section className="ea-card">
      <header className="ea-card-head">
        <Avatar name={bot.name} kind={bot.kind} size="lg" />
        <div>
          <div className="ea-name-row">
            <h2 className="ea-name">{bot.name}</h2>
            <BotKindBadge kind={bot.kind} />
            <ApprovalPolicyBadge policy={bot.approvalPolicy} />
          </div>
          <p className="ea-role">{bot.role} · <span className="ea-mono">{bot.id}</span></p>
        </div>
      </header>

      <div className="ea-form">
        <div className="ea-form-grid">
          <Field label="名称" required>
            <TextInput value={name} onChange={setName} />
          </Field>
          <Field label="岗位" required>
            <TextInput value={role} onChange={setRole} />
          </Field>
        </div>
        <Field label="Persona" required hint="注入到会话 setup，决定 Bot 身份、边界与做事方式。">
          <TextArea value={persona} onChange={setPersona} rows={5} />
        </Field>
        <div className="ea-form-grid">
          <Field label="Provider">
            <TextInput value={provider} onChange={setProvider} />
          </Field>
          <Field label="模型">
            <TextInput value={model} onChange={setModel} />
          </Field>
          <Field label="推理档位">
            <TextInput value={reasoning} onChange={setReasoning} placeholder="留空使用 provider 默认" />
          </Field>
        </div>
        <div className="ea-form-grid">
          <Field label="工具策略">
            <Select
              value={policyMode}
              onChange={(value) => setPolicyMode(value as 'all' | 'allowlist')}
              options={[
                { value: 'all', label: '全部可见工具（再应用 DSH 岗位限制）' },
                { value: 'allowlist', label: '仅白名单工具' },
              ]}
            />
          </Field>
          <Field label="审批策略">
            <Select
              value={approvalPolicy}
              onChange={(value) => setApprovalPolicy(value as Bot['approvalPolicy'])}
              options={[
                { value: 'inherit', label: '继承项目 / 组织策略' },
                { value: 'strict', label: '严格：中风险也要审批' },
                { value: 'auto', label: '自动：低中风险直接执行' },
              ]}
            />
          </Field>
          <Field label="单任务步数上限">
            <TextInput value={maxSteps} onChange={setMaxSteps} type="number" />
          </Field>
        </div>
        {policyMode === 'allowlist' ? (
          <Field label="工具白名单（每行一个）">
            <TextArea value={allowList} onChange={setAllowList} rows={6} />
          </Field>
        ) : null}
        <Field label="工具黑名单（每行一个）">
          <TextArea value={denyList} onChange={setDenyList} rows={3} />
        </Field>
        <label className="ea-checkbox">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          <span>启用该 Bot</span>
        </label>
        {error ? <p className="ea-error">{error}</p> : null}
        <div className="ea-control-actions">
          <button className="ea-btn ea-btn-primary" onClick={() => void save()} disabled={!name.trim() || !role.trim() || !persona.trim() || pending === 'save'}>
            {pending === 'save' ? '保存中…' : '保存 Bot 配置'}
          </button>
          <span className="ea-muted">最后更新 {relativeTime(bot.updatedAt)}</span>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* ontology                                                            */
/* ------------------------------------------------------------------ */

function OntologyAdmin(): ReactNode {
  const toast = useToast();
  const domains = useApiData<OntologyDomainSummary[]>('ontology:domains', ontologyApi.list, { mock: mockOntologyDomains, cacheMs: 15_000 });
  const [selected, setSelected] = useState('');
  const active = selected || domains.data?.[0]?.id || '';
  const schema = useApiData<{ domain: string; version: number; schema: Record<string, unknown> }>(
    `ontology:schema:${active}`,
    () => ontologyApi.get(active),
    { mock: { domain: active, version: 3, schema: mockOntologySchema }, cacheMs: 15_000, enabled: Boolean(active) },
  );
  const { pending, run } = useMutate();
  const [validateResult, setValidateResult] = useState<{ ok: boolean; errors: string[] } | null>(null);
  const [publishResult, setPublishResult] = useState<{ ok: boolean; version: number } | null>(null);

  const validate = () =>
    run('validate', () => ontologyApi.validate(active), {
      onSuccess: (result) => {
        setValidateResult(result);
        toast.push(result.ok ? 'ok' : 'err', result.ok ? '本体校验通过' : '本体校验失败');
      },
      onError: (message) => toast.push('err', message),
    });

  const publish = () =>
    run('publish', () => ontologyApi.publish(active), {
      onSuccess: (result) => {
        setPublishResult(result);
        toast.push(result.ok ? 'ok' : 'err', result.ok ? `已发布 v${result.version}` : '发布失败');
        domains.refresh();
        schema.refresh();
      },
      onError: (message) => toast.push('err', message),
    });

  return (
    <div className="ea-admin-grid">
      <section className="ea-card ea-admin-sidebar">
        <div className="ea-section-head">
          <h2 className="ea-section-title">本体域</h2>
          <span className="ea-section-extra">{domains.data?.length ?? 0}</span>
        </div>
        {domains.loading && (domains.data ?? []).length === 0 ? <Spinner label="加载…" /> : (
          <div className="ea-admin-bot-list">
            {(domains.data ?? []).map((domain) => (
              <button
                key={domain.id}
                className={`ea-admin-bot-item${active === domain.id ? ' ea-admin-bot-active' : ''}`}
                onClick={() => { setSelected(domain.id); setValidateResult(null); setPublishResult(null); }}
              >
                <span className="ea-admin-bot-main">
                  <span className="ea-admin-bot-name">{domain.label}</span>
                  <span className="ea-admin-bot-role ea-mono">{domain.id} · v{domain.version}</span>
                </span>
                <Badge tone={domain.status === 'published' ? 'ok' : 'warn'}>{domain.status === 'published' ? '已发布' : '草稿'}</Badge>
              </button>
            ))}
          </div>
        )}
        {domains.degraded ? <p className="ea-muted" style={{ marginTop: 10 }}>演示数据</p> : null}
      </section>

      <div className="ea-admin-main">
        {schema.degraded ? <DegradedBanner error={schema.error} what="本体 schema" /> : null}
        <section className="ea-card">
          <header className="ea-section-head">
            <h2 className="ea-section-title">Schema · {active || '—'}</h2>
            <div className="ea-actions">
              <button className="ea-btn ea-btn-sm" onClick={() => { schema.refresh(); domains.refresh(); }}><RefreshIcon size={13} /> 刷新</button>
              <button className="ea-btn ea-btn-sm" onClick={() => void validate()} disabled={!active || pending === 'validate'}>校验</button>
              <button className="ea-btn ea-btn-sm ea-btn-primary" onClick={() => void publish()} disabled={!active || pending === 'publish'}>
                {pending === 'publish' ? '发布中…' : '发布新版本'}
              </button>
            </div>
          </header>
          {validateResult ? (
            <div className={`ea-banner ${validateResult.ok ? 'ea-banner-ok' : 'ea-banner-danger'}`}>
              {validateResult.ok ? '校验通过：引用完整性与策略语法正常。' : (
                <><strong>校验失败：</strong><ul className="ea-error-list">{validateResult.errors.map((error) => <li key={error}>{error}</li>)}</ul></>
              )}
            </div>
          ) : null}
          {publishResult ? (
            <div className={`ea-banner ${publishResult.ok ? 'ea-banner-ok' : 'ea-banner-danger'}`}>
              {publishResult.ok ? `已发布版本 v${publishResult.version}` : '发布失败'}
            </div>
          ) : null}
          {schema.loading ? <LoadingBlock label="加载 schema…" rows={2} /> : <CodeBlock value={schema.data?.schema ?? {}} maxHeight={520} />}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* audit                                                               */
/* ------------------------------------------------------------------ */

const AUDIT_ACTION_TONE = (decision?: string) => DECISION_TONE[decision ?? ''] ?? 'muted';

function AuditAdmin(): ReactNode {
  const [projectId, setProjectId] = useState('all');
  const [limit, setLimit] = useState('50');
  const projects = useApiData<Project[]>('projects', projectsApi.list, { mock: mockProjects, cacheMs: 20_000 });
  const audit = useApiData<AuditEvent[]>('audit', () => auditApi.list({
    projectId: projectId === 'all' ? undefined : projectId,
    limit: Number.parseInt(limit, 10) || 50,
  }), {
    mock: mockAudit,
    cacheMs: 5_000,
    pollMs: 20_000,
  });
  const projectName = (id?: string) => projects.data?.find((project) => project.id === id)?.name ?? id ?? '—';

  return (
    <div className="ea-audit">
      {audit.degraded ? <DegradedBanner error={audit.error} what="审计" /> : null}
      <div className="ea-toolbar">
        <div className="ea-toolbar-left">
          <Select
            value={projectId}
            onChange={setProjectId}
            options={[{ value: 'all', label: '全部项目' }, ...(projects.data ?? []).map((project) => ({ value: project.id, label: project.name }))]}
          />
          <Select
            value={limit}
            onChange={setLimit}
            options={[
              { value: '20', label: '最近 20 条' },
              { value: '50', label: '最近 50 条' },
              { value: '100', label: '最近 100 条' },
            ]}
          />
        </div>
        <div className="ea-toolbar-right">
          <span className="ea-muted">脱敏后写入 audit.jsonl</span>
          <button className="ea-btn" onClick={audit.refresh} disabled={audit.loading}><RefreshIcon size={14} /> 刷新</button>
        </div>
      </div>

      {audit.loading && (audit.data ?? []).length === 0 ? (
        <LoadingBlock label="加载审计…" />
      ) : (audit.data ?? []).length === 0 ? (
        <EmptyState title="没有审计记录" description="Bot 的查询、动作与审批决策都会写入审计。触发一些任务或本体动作后再看。" />
      ) : (
        <div className="ea-table-wrap">
          <table className="ea-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作者</th>
                <th>动作</th>
                <th>决策</th>
                <th>风险</th>
                <th>项目 / 任务</th>
                <th>结果</th>
              </tr>
            </thead>
            <tbody>
              {(audit.data ?? []).map((event) => (
                <tr key={event.id}>
                  <td className="ea-nowrap"><TimeAgo iso={event.at} /></td>
                  <td>{event.actorType === 'user' ? '用户' : event.actorType === 'system' ? '系统' : 'Bot'}<div className="ea-table-sub ea-mono">{event.actorId ?? '—'}</div></td>
                  <td className="ea-mono">{event.action}</td>
                  <td>{event.decision ? <Badge tone={AUDIT_ACTION_TONE(event.decision)}>{event.decision}</Badge> : <span className="ea-muted">—</span>}</td>
                  <td>{event.risk ? <RiskBadge risk={event.risk} /> : <span className="ea-muted">—</span>}</td>
                  <td>
                    <div>{projectName(event.projectId)}</div>
                    {event.taskId ? <div className="ea-table-sub"><TaskStatusBadge status={undefined} /> <span className="ea-mono">{event.taskId}</span></div> : null}
                  </td>
                  <td className="ea-audit-result">{event.result ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* health                                                              */
/* ------------------------------------------------------------------ */

function HealthAdmin(): ReactNode {
  const { health, loading, error, refresh } = useHostHealth();
  const [pinged, setPinged] = useState<string | null>(null);
  const [pingPending, setPingPending] = useState(false);

  const ping = async () => {
    setPingPending(true);
    try {
      const response = await fetch('/enterprise/api/ping', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      const body = await response.json().catch(() => ({}));
      setPinged(`HTTP ${response.status} · ${JSON.stringify(body).slice(0, 160)}`);
    } catch (cause) {
      setPinged(`失败：${errorText(cause)}`);
    } finally {
      setPingPending(false);
    }
  };

  return (
    <div className="ea-grid ea-grid-2">
      <section className="ea-card">
        <header className="ea-section-head">
          <h2 className="ea-section-title">Host 状态</h2>
          <button className="ea-btn ea-btn-sm" onClick={refresh} disabled={loading}><RefreshIcon size={13} /> 检查</button>
        </header>
        <KVList
          items={[
            { key: 'ok', label: '服务', value: health?.ok ? <Badge tone="ok">正常</Badge> : error ? <Badge tone="danger">不可用</Badge> : '—' },
            { key: 'service', label: '服务名', value: health?.service ?? '—', mono: true },
            { key: 'version', label: '版本', value: health?.version ?? '—' },
            { key: 'started', label: '启动时间', value: health ? new Date(health.startedAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
            { key: 'uptime', label: '运行时长', value: health ? `${Math.round(health.uptimeSeconds)} 秒` : '—' },
            { key: 'origin', label: 'API 前缀', value: '/enterprise', mono: true },
          ]}
        />
        {error ? <p className="ea-error" style={{ marginTop: 12 }}>{error}</p> : null}
        <div className="ea-card-actions">
          <button className="ea-btn" onClick={() => void ping()} disabled={pingPending}>
            {pingPending ? 'Ping 中…' : 'Ping /api/ping'}
          </button>
        </div>
        {pinged ? <CodeBlock value={pinged} maxHeight={120} /> : null}
      </section>

      <section className="ea-card">
        <h2 className="ea-name">产品 API 清单</h2>
        <p className="ea-role">UI 只通过这些只读 / 写接口取数，不直接 import Host。</p>
        <div className="ea-endpoint-list">
          {ENDPOINTS.map(({ method, path, label }) => (
            <div className="ea-endpoint" key={path}>
              <span className={`ea-method ea-method-${method.toLowerCase()}`}>{method}</span>
              <span className="ea-endpoint-path ea-mono">{path}</span>
              <span className="ea-endpoint-label">{label}</span>
            </div>
          ))}
        </div>
        <div className="ea-banner ea-banner-muted" style={{ marginTop: 12 }}>
          <strong>M1 说明：</strong>项目内用户消息只走 <span className="ea-code">POST /projects/:id/messages</span>；UI 不提供工作 Bot 聊天框，任务控制是独立控制面动作。
        </div>
      </section>
    </div>
  );
}
