/** 项目详情：统一 Tabs（对话 / 任务 / 记忆 / 交付物 / 本体 / 概览 / 设置）。 */
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Bot, FeedItem, MessageReceipt, Project, Task } from '@ea/shared'
import { botsApi, openArtifactFile, projectsApi } from '../api.ts'
import { relativeTime, shortId, useApiData, useDsh, useMutate, type ResourceState } from '../data.ts'
import { mockBots, mockFeed, mockProjects, mockTasks } from '../mock.ts'
import { useToast } from '../toast.ts'
import {
  Avatar,
  Badge,
  Checkbox,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  KVList,
  LoadingBlock,
  MetaDot,
  Page,
  PageHeader,
  Progress,
  ProjectStatusBadge,
  Section,
  Select,
  Tabs,
  TaskStatusBadge,
  TextArea,
  TextInput,
  TimeAgo,
} from '../components.ts'
import { ArrowLeftIcon, FileIcon, RefreshIcon } from '../icons.ts'
import { ProjectTimeline } from './project-timeline.ts'
import { ProjectAttention } from './project-attention.tsx'
import { ProjectTasks } from './project-tasks.ts'
import { ProjectMemory } from './project-memory.ts'
import { ProjectOntology } from './project-ontology.ts'
import { ProjectFlow } from './project-flow.tsx'
import { ProjectPlanPanel } from './project-plan.tsx'

// Stable identity: a fresh Map on every getSnapshot would loop React.
const EMPTY_SESSION_STATUS = new Map<string, any>()

const TABS = [
  { key: 'timeline', label: '项目对话' },
  { key: 'attention', label: '待你决定' },
  { key: 'tasks', label: '任务' },
  { key: 'plan', label: '执行计划' },
  { key: 'flow', label: '流程' },
  { key: 'memory', label: '记忆' },
  { key: 'deliverables', label: '交付物' },
  { key: 'ontology', label: '本体' },
  { key: 'overview', label: '概览' },
  { key: 'settings', label: '设置' },
]

/** Pending native question rendered inside the project view. */
function ProjectPendingQuestion({ projectId }: { projectId: string }): ReactNode {
  const ctx = useDsh()
  const sessions = useApiData<Array<{ sessionId: string; kind: string }>>(`project:${projectId}:sessions`, () => projectsApi.sessions(projectId), { cacheMs: 2_000, pollMs: 5_000 })
  const uiSession = ctx?.uiSession as {
    sessionStatus: {
      subscribe: (listener: () => void) => () => void
      getSnapshot: () => Map<string, { pendingInteraction?: {
        kind: string
        questions: Array<{ id: string; question: string; options?: Array<{ label: string; description?: string }> }>
        answer: (answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> }) => Promise<void>
      } }>
    }
  } | undefined
  const status = useSyncExternalStore(
    listener => (uiSession === undefined ? () => {} : uiSession.sessionStatus.subscribe(listener)),
    () => (uiSession === undefined ? EMPTY_SESSION_STATUS : uiSession.sessionStatus.getSnapshot()),
    () => EMPTY_SESSION_STATUS,
  )
  const lead = (sessions.data ?? []).find(session => session.kind === 'lead')
  const pending = lead === undefined ? undefined : status.get(lead.sessionId)?.pendingInteraction
  const [selected, setSelected] = useState('')
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  if (pending === undefined || pending.kind !== 'question' || pending.questions.length === 0) return null
  const question = pending.questions[0]!
  const submit = (): void => {
    if (busy || (selected === '' && custom.trim() === '')) return
    setBusy(true)
    void pending.answer({ answers: [{ id: question.id, selected: selected === '' ? [] : [selected], ...(custom.trim() === '' ? {} : { custom: custom.trim() }) }] })
      .catch(() => {})
      .finally(() => { setBusy(false); setSelected(''); setCustom('') })
  }
  return (
    <section className="ea-project-question" role="alert">
      <div className="ea-project-question-head"><strong>主 Bot 需要你决定</strong><span>项目内直接回答</span></div>
      <p>{question.question}</p>
      {(question.options ?? []).length > 0 ? <div className="ea-project-question-options">{(question.options ?? []).map((option: { label: string; description?: string }) => <button type="button" key={option.label} className={selected === option.label ? 'ea-btn ea-btn-primary' : 'ea-btn'} onClick={() => setSelected(option.label)}>{option.label}</button>)}</div> : null}
      <TextArea value={custom} onChange={setCustom} rows={2} placeholder="也可以直接输入回答" />
      <div className="ea-control-actions"><button type="button" className="ea-btn ea-btn-primary" disabled={busy || (selected === '' && custom.trim() === '')} onClick={submit}>{busy ? '提交中…' : '提交回答'}</button></div>
    </section>
  )
}

export function ProjectDetailPage({ projectId, onBack, onProjectGone }: { projectId: string; onBack: () => void; onProjectGone: () => void }): ReactNode {
  const toast = useToast()
  const [tab, setTab] = useState('timeline')
  const [receipts, setReceipts] = useState<Record<string, MessageReceipt>>({})

  const projectRes = useApiData<Project>(`project:${projectId}`, () => projectsApi.get(projectId), {
    mock: mockProjects.find(project => project.id === projectId),
    cacheMs: 5_000,
    pollMs: 15_000,
  })
  const botsRes = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 10_000 })
  const membersRes = useApiData<Bot[]>(`project:${projectId}:members`, () => projectsApi.members(projectId), {
    mock: mockBots.filter(bot => (mockProjects.find(project => project.id === projectId)?.memberBotIds ?? []).includes(bot.id)),
    cacheMs: 10_000,
  })
  const tasksRes = useApiData<Task[]>(`project:${projectId}:tasks`, () => projectsApi.tasks(projectId), {
    mock: mockTasks[projectId] ?? [],
    cacheMs: 4_000,
    pollMs: 10_000,
  })
  const feedRes = useApiData<FeedItem[]>(`project:${projectId}:feed`, () => projectsApi.feed(projectId, { limit: 100 }), {
    mock: mockFeed[projectId] ?? [],
    cacheMs: 2_000,
    pollMs: 4_000,
  })
  const receiptsRes = useApiData<MessageReceipt[]>(`project:${projectId}:receipts`, () => projectsApi.receipts(projectId), {
    cacheMs: 0,
    pollMs: 4_000,
  })
  useEffect(() => {
    const rows = receiptsRes.data
    if (!rows || rows.length === 0) return
    setReceipts((previous) => {
      const next = { ...previous }
      for (const receipt of rows) next[receipt.messageId] = receipt
      return next
    })
  }, [receiptsRes.data])

  const project = projectRes.data
  const bots = botsRes.data ?? []
  const members = useMemo(() => {
    const list = [...(membersRes.data ?? [])]
    if (project) {
      const lead = bots.find(bot => bot.id === project.leadBotId)
      if (lead && !list.some(member => member.id === lead.id)) list.unshift(lead)
    }
    return list
  }, [membersRes.data, bots, project])
  const tasks = tasksRes.data ?? []

  const refreshAll = () => {
    projectRes.refresh()
    membersRes.refresh()
    tasksRes.refresh()
    feedRes.refresh()
  }

  if (projectRes.loading && !project) {
    return (
      <Page>
        <LoadingBlock label="加载项目…" rows={4} />
      </Page>
    )
  }

  if (!project) {
    return (
      <Page>
        <PageHeader
          title="项目不可用"
          subtitle={projectRes.error ?? '项目可能存在，但 Host API 尚未返回数据。'}
          back={{ label: '返回项目列表', onClick: onBack }}
          actions={<HealthPill />}
        />
        <ErrorBanner
          message={projectRes.error ?? '未找到该项目'}
          onRetry={projectRes.refresh}
          hint={<span>确认项目 ID：<span className="ea-code">{projectId}</span>；或返回列表重试。</span>}
        />
        <div style={{ marginTop: 16 }}>
          <button className="ea-btn" onClick={onProjectGone}>返回项目列表</button>
        </div>
      </Page>
    )
  }

  const workTasks = tasks.filter(task => task.kind !== 'gate')
  const gateTasks = tasks.filter(task => task.kind === 'gate')
  const taskCount = workTasks.length || project.summaries.taskCount
  const doneCount = workTasks.filter(task => task.status === 'done').length || project.summaries.doneCount
  const gateCount = gateTasks.length || project.summaries.gateCount || 0
  const gateDoneCount = gateTasks.filter(task => task.status === 'done').length || project.summaries.gateDoneCount || 0
  const runningCount = workTasks.filter(task => task.status === 'planning' || task.status === 'running' || task.status === 'waiting_input').length
  const openApprovals = project.summaries.openApprovals

  return (
    <Page>
      <PageHeader
        title={project.name}
        back={{ label: '项目', onClick: onBack }}
        badges={
          <>
            <ProjectStatusBadge status={project.status} />
            {runningCount > 0 ? <Badge tone="accent">{runningCount} 个任务进行中</Badge> : null}
            {openApprovals > 0 ? <Badge tone="warn">{openApprovals} 个待审批</Badge> : null}
          </>
        }
        subtitle={project.goal}
        actions={
          <>
            <HealthPill />
            <button className="ea-btn" onClick={refreshAll} disabled={projectRes.loading}><RefreshIcon size={14} /> 刷新</button>
          </>
        }
      />

      {projectRes.degraded || tasksRes.degraded ? (
        <DegradedBanner error={projectRes.error ?? tasksRes.error} what="项目" />
      ) : null}
      {projectRes.error && !projectRes.degraded ? <ErrorBanner message={projectRes.error} onRetry={projectRes.refresh} /> : null}

      <div className="ea-project-stats">
        <div className="ea-stat">
          <div className="ea-stat-label">任务进度</div>
          <div className="ea-stat-value">{doneCount}/{taskCount}</div>
          <Progress value={doneCount} max={taskCount || 1} />
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">验收门</div>
          <div className="ea-stat-value">{gateDoneCount}/{gateCount}</div>
          <Progress value={gateDoneCount} max={gateCount || 1} />
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">进行中 / 等待输入</div>
          <div className="ea-stat-value">{runningCount}</div>
          <div className="ea-stat-sub">含运行与等待输入的 Bot 任务</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">待审批</div>
          <div className="ea-stat-value">{openApprovals}</div>
          <div className="ea-stat-sub">中高风险动作需人工批准</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">最近活动</div>
          <div className="ea-stat-value ea-stat-value-sm">{relativeTime(project.summaries.lastActivityAt ?? project.updatedAt)}</div>
          <div className="ea-stat-sub">工作区 <span className="ea-code">{project.workspacePath}</span></div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">项目成员</div>
          <div className="ea-stat-avatars">
            {members.length === 0 ? <span className="ea-muted">未绑定</span> : members.map(member => (
              <span className="ea-avatar-stack" key={member.id} title={`${member.name} · ${member.role}`}>
                <Avatar name={member.name} kind={member.kind} size="sm" />
              </span>
            ))}
          </div>
          <div className="ea-stat-sub">主 Bot 负责承接项目对话</div>
        </div>
      </div>

      <ProjectPendingQuestion projectId={projectId} />
      <Tabs
        tabs={TABS.map((item) => {
          if (item.key === 'tasks') return { ...item, badge: tasks.length || undefined }
          if (item.key === 'memory') return item
          return item
        })}
        active={tab}
        onChange={setTab}
        className="ea-project-tabs"
      />

      <div className="ea-tab-panel">
        {tab === 'timeline' ? (
          <ProjectTimeline
            project={project}
            bots={bots}
            tasks={tasks}
            feed={feedRes}
            receipts={receipts}
            onReceipt={receipt => setReceipts(current => ({ ...current, [receipt.messageId]: receipt }))}
            onOpenTasks={() => setTab('tasks')}
          />
        ) : null}
        {tab === 'attention' ? <ProjectAttention project={project} /> : null}
        {tab === 'tasks' ? (
          <ProjectTasks
            project={project}
            members={members}
            tasks={tasks}
            feed={feedRes}
            tasksState={tasksRes}
            onRefresh={refreshAll}
          />
        ) : null}
        {tab === 'plan' ? <ProjectPlanPanel projectId={projectId} tasks={tasks} /> : null}
        {tab === 'flow' ? <ProjectFlow project={project} tasks={tasks} onNavigate={setTab} /> : null}
        {tab === 'memory' ? <ProjectMemory project={project} /> : null}
        {tab === 'deliverables' ? <DeliverablesTab project={project} tasks={tasks} /> : null}
        {tab === 'ontology' ? <ProjectOntology project={project} /> : null}
        {tab === 'overview' ? (
          <OverviewTab
            project={project}
            members={members}
            tasks={tasks}
            feed={feedRes}
            onNavigate={setTab}
          />
        ) : null}
        {tab === 'settings' ? (
          <SettingsTab
            project={project}
            bots={bots}
            onSaved={() => {
              projectRes.refresh()
              toast.push('ok', '项目设置已保存')
            }}
            onError={message => toast.push('err', message)}
          />
        ) : null}
      </div>
    </Page>
  )
}

function DeliverablesTab({ project, tasks }: { project: Project; tasks: Task[] }): ReactNode {
  const artifacts = tasks.flatMap(task => [
    ...task.artifacts,
    ...(task.result?.artifacts ?? []),
  ])
  const unique = [...new Set(artifacts)]
  return (
    <div className="ea-deliverables">
      <Section title="来自任务产物的文件">
        {unique.length === 0 ? (
          <EmptyState
            icon={<FileIcon size={26} />}
            title="还没有任务产物"
            description="任务完成后，产物会出现在这里，可直接打开或预览。"
          />
        ) : (
          <div className="ea-chip-row">
            {unique.map(item => (
              <button
                type="button"
                className="ea-chip ea-chip-button"
                key={item}
                title={item}
                onClick={() => void openArtifactFile(item)}
              >
                <FileIcon size={12} /> {item.split('/').pop() ?? item}
              </button>
            ))}
          </div>
        )}
      </Section>
      <section className="ea-card ea-card-muted">
        <h3 className="ea-name">交付物会包含什么</h3>
        <ul className="ea-check-list">
          <li>任务产物与结果证据（文件、链接、回执）</li>
          <li>本体 <span className="ea-code">Deliverable</span> 实例（客户、收件人、外发状态）</li>
          <li>外发动作的审批记录与审计链</li>
        </ul>
        <p className="ea-muted">项目：{project.name} · 关联本体域 {project.ontologyDomain}</p>
      </section>
    </div>
  )
}

function OverviewTab({
  project,
  members,
  tasks,
  feed,
  onNavigate,
}: {
  project: Project
  members: Bot[]
  tasks: Task[]
  feed: ResourceState<FeedItem[]>
  onNavigate: (tab: string) => void
}): ReactNode {
  const lead = members.find(member => member.id === project.leadBotId)
  const recent = (feed.data ?? []).slice(-8).reverse()

  return (
    <div className="ea-overview">
      <div className="ea-grid ea-grid-2">
        <section className="ea-card">
          <h2 className="ea-name">项目概要</h2>
          <KVList
            items={[
              { key: 'status', label: '状态', value: <ProjectStatusBadge status={project.status} /> },
              { key: 'lead', label: '主 Bot', value: lead ? `${lead.name}（${lead.id}）` : project.leadBotId },
              { key: 'members', label: '成员', value: members.length === 0 ? '—' : members.map(member => member.name).join('、') },
              { key: 'workspace', label: '工作区', value: project.workspacePath, mono: true },
              { key: 'ontology', label: '本体域', value: project.ontologyDomain, mono: true },
              { key: 'createdBy', label: '创建者', value: project.createdBy === 'user' ? '用户' : '主 Bot' },
              { key: 'created', label: '创建时间', value: relativeTime(project.createdAt) },
              { key: 'updated', label: '更新时间', value: relativeTime(project.updatedAt) },
            ]}
          />
          <div className="ea-card-actions">
            <button className="ea-btn" onClick={() => onNavigate('timeline')}>去项目对话</button>
            <button className="ea-btn" onClick={() => onNavigate('tasks')}>看任务</button>
            <button className="ea-btn" onClick={() => onNavigate('settings')}>项目设置</button>
          </div>
        </section>

        <section className="ea-card">
          <h2 className="ea-name">目标与成功标准</h2>
          <p className="ea-overview-goal">{project.goal}</p>
          {project.scope ? (
            <>
              <h3 className="ea-task-section-title">范围</h3>
              <p className="ea-overview-scope">{project.scope}</p>
            </>
          ) : null}
          <h3 className="ea-task-section-title">成功标准</h3>
          {project.successCriteria.length === 0 ? (
            <p className="ea-muted">未填写成功标准。</p>
          ) : (
            <ul className="ea-check-list">
              {project.successCriteria.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
          )}
        </section>
      </div>

      <Section title="最近动态" extra={<button className="ea-btn ea-btn-sm" onClick={() => onNavigate('timeline')}>查看完整时间线</button>}>
        {recent.length === 0 ? (
          <EmptyState title="还没有动态" description="项目对话、工作 Bot 反馈和系统事件会显示在这里。" />
        ) : (
          <div className="ea-list">
            {recent.map((item, index) => (
              <div className="ea-row" key={index}>
                <div className="ea-activity-main">
                  <ActivityText item={item} members={members} />
                  <div className="ea-row-sub">
                    {item.type === 'message' ? <TimeAgo iso={item.message.createdAt} /> : item.type === 'feedback' ? <TimeAgo iso={item.feedback.createdAt} /> : null}
                  </div>
                </div>
                {item.type === 'feedback' ? <Badge tone="purple">工作 Bot 反馈</Badge> : null}
                {item.type === 'system' ? <Badge tone="muted">系统事件</Badge> : null}
                {item.type === 'message' ? <Badge tone={item.message.authorType === 'user' ? 'info' : 'default'}>{item.message.authorType === 'user' ? '用户' : '主 Bot'}</Badge> : null}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="任务分布">
        <div className="ea-distribution">
          {(['todo', 'ready', 'planning', 'running', 'waiting_input', 'review', 'done', 'failed', 'cancelled'] as const).map((status) => {
            const count = tasks.filter(task => task.status === status).length
            return (
              <div className={`ea-dist-item${count === 0 ? ' ea-dist-empty' : ''}`} key={status}>
                <TaskStatusBadge status={status} />
                <span className="ea-dist-count">{count}</span>
              </div>
            )
          })}
        </div>
      </Section>
    </div>
  )
}

function ActivityText({ item, members }: { item: FeedItem; members: Bot[] }): ReactNode {
  if (item.type === 'message') {
    const name = item.message.authorType === 'user' ? '你' : members.find(member => member.id === item.message.authorId)?.name ?? '主 Bot'
    return <span><strong>{name}</strong>：{item.message.content.slice(0, 96)}{item.message.content.length > 96 ? '…' : ''}</span>
  }
  if (item.type === 'feedback') {
    const author = members.find(member => member.id === item.feedback.authorBotId)?.name ?? item.feedback.authorBotId
    return <span><strong>{author}</strong>（工作 Bot 反馈）：{item.feedback.content.slice(0, 96)}{item.feedback.content.length > 96 ? '…' : ''}</span>
  }
  const event = item.event as Record<string, unknown>
  const kind = typeof event.kind === 'string' ? event.kind : '系统事件'
  const message = typeof event.message === 'string' ? event.message : ''
  return <span><strong>系统</strong>：{kind}{message ? ` · ${message}` : ''}</span>
}

function SettingsTab({
  project,
  bots,
  onSaved,
  onError,
}: {
  project: Project
  bots: Bot[]
  onSaved: () => void
  onError: (message: string) => void
}): ReactNode {
  const { pending, run } = useMutate()
  const [name, setName] = useState(project.name)
  const [goal, setGoal] = useState(project.goal)
  const [scope, setScope] = useState(project.scope)
  const [criteria, setCriteria] = useState(project.successCriteria.join('\n'))
  const [status, setStatus] = useState(project.status)
  const [memberIds, setMemberIds] = useState<string[]>(project.memberBotIds)
  const [ontologyDomain, setOntologyDomain] = useState(project.ontologyDomain)
  const [error, setError] = useState<string | undefined>()

  const toggleMember = (botId: string, checked: boolean) => {
    setMemberIds(current => checked ? [...new Set([...current, botId])] : current.filter(id => id !== botId))
  }

  const save = () =>
    run('save', () => projectsApi.patch(project.id, {
      name: name.trim(),
      goal: goal.trim(),
      scope,
      successCriteria: criteria.split('\n').map(line => line.trim()).filter(Boolean),
      status: status as Project['status'],
      memberBotIds: memberIds,
      ontologyDomain: ontologyDomain.trim(),
    }), {
      onSuccess: () => {
        setError(undefined)
        onSaved()
      },
      onError: (message) => {
        setError(message)
        onError(message)
      },
    })

  return (
    <div className="ea-settings">
      <div className="ea-grid ea-grid-2">
        <section className="ea-card">
          <h2 className="ea-name">项目信息</h2>
          <div className="ea-form">
            <Field label="项目名称" required>
              <TextInput value={name} onChange={setName} />
            </Field>
            <Field label="项目目标" required>
              <TextArea value={goal} onChange={setGoal} rows={3} />
            </Field>
            <Field label="范围">
              <TextArea value={scope} onChange={setScope} rows={3} />
            </Field>
            <Field label="成功标准（每行一条）">
              <TextArea value={criteria} onChange={setCriteria} rows={4} />
            </Field>
            <div className="ea-form-grid">
              <Field label="项目状态">
                <Select
                  value={status}
                  onChange={value => setStatus(value as Project['status'])}
                  options={[
                    { value: 'planning', label: '规划中' },
                    { value: 'active', label: '进行中' },
                    { value: 'paused', label: '已暂停' },
                    { value: 'completed', label: '已完成' },
                    { value: 'archived', label: '已归档' },
                  ]}
                />
              </Field>
              <Field label="本体域">
                <TextInput value={ontologyDomain} onChange={setOntologyDomain} />
              </Field>
            </div>
            {error ? <p className="ea-error">{error}</p> : null}
            <div className="ea-control-actions">
              <button className="ea-btn ea-btn-primary" onClick={() => void save()} disabled={!name.trim() || !goal.trim() || pending === 'save'}>
                {pending === 'save' ? '保存中…' : '保存项目设置'}
              </button>
            </div>
          </div>
        </section>

        <section className="ea-card">
          <h2 className="ea-name">项目成员</h2>
          <p className="ea-role">成员 Bot 可被主 Bot 派活；主 Bot 固定为项目对话唯一承接者，不可移除。</p>
          <div className="ea-member-list">
            {bots.map((bot) => {
              const isLead = bot.id === project.leadBotId
              return (
                <div className="ea-member-row" key={bot.id}>
                  <Avatar name={bot.name} kind={bot.kind} size="sm" />
                  <div className="ea-member-main">
                    <div className="ea-row-title">{bot.name} {isLead ? <Badge tone="accent">主 Bot</Badge> : null}</div>
                    <div className="ea-row-sub">{bot.role}</div>
                  </div>
                  <Checkbox
                    checked={isLead || memberIds.includes(bot.id)}
                    disabled={isLead}
                    onChange={checked => toggleMember(bot.id, checked)}
                    label=""
                  />
                </div>
              )
            })}
          </div>
          <div className="ea-banner ea-banner-muted" style={{ marginTop: 12 }}>
            项目内不提供工作 Bot 聊天框；对工作 Bot 的干预通过任务控制（停止 / 追加指令 / 改任务书 / 重派）完成。
          </div>
          <KVList
            items={[
              { key: 'id', label: '项目 ID', value: project.id, mono: true },
              { key: 'lead', label: '主 Bot', value: project.leadBotId, mono: true },
              { key: 'workspace', label: '工作区', value: project.workspacePath, mono: true },
            ]}
          />
        </section>
      </div>
    </div>
  )
}
