/** 项目页：项目列表、新建项目、进入项目详情。 */
import { useMemo, useState, type ReactNode } from 'react'
import type { Approval, Bot, Project, ProjectCreate } from '@ea/shared'
import { approvalsApi, botsApi, projectsApi } from '../api.ts'
import { relativeTime, useApiData, type ResourceState } from '../data.ts'
import { mockApprovals, mockBots, mockProjects } from '../mock.ts'
import { useToast } from '../toast.ts'
import {
  Avatar,
  Badge,
  Card,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  LoadingBlock,
  MetaDot,
  Modal,
  Page,
  PageHeader,
  Progress,
  ProjectStatusBadge,
  SearchInput,
  Select,
  TextArea,
  TextInput,
  TimeAgo,
} from '../components.ts'
import { PlusIcon, ProjectsIcon, RefreshIcon } from '../icons.ts'
import { useEaNavigation } from '../navigation.ts'
import { ProjectDetailPage } from './project-detail.ts'

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'active', label: '进行中' },
  { key: 'planning', label: '规划中' },
  { key: 'paused', label: '已暂停' },
  { key: 'completed', label: '已完成' },
  { key: 'archived', label: '已归档' },
]

export function ProjectsPanel(): ReactNode {
  const toast = useToast()
  const navigation = useEaNavigation()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [scope, setScope] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [creating, setCreating] = useState(false)

  const projects = useApiData<Project[]>('projects', projectsApi.list, { mock: mockProjects, cacheMs: 6_000, pollMs: 20_000 })
  const bots = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 10_000, enabled: creating })
  const pendingApprovals = useApiData<Approval[]>('approvals:pending', () => approvalsApi.list({ status: 'pending' }), {
    mock: mockApprovals.filter(approval => approval.status === 'pending'),
    cacheMs: 10_000,
    pollMs: 15_000,
  })

  const items = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return (projects.data ?? []).filter((project) => {
      if (scope === 'mine' && project.createdBy !== 'user') return false
      if (status !== 'all' && project.status !== status) return false
      if (keyword && !project.name.toLowerCase().includes(keyword) && !project.goal.toLowerCase().includes(keyword)) return false
      return true
    })
  }, [projects.data, query, status, scope])

  // Opening a project moves the shell to the second level, so the sidebar shows
  // the project tree and the conversation column keeps its width. Without the
  // shell face (a panel rendered on its own) the panel keeps the old behavior.
  const openProject = (projectId: string): void => {
    if (navigation !== undefined) {
      navigation.openProjectConversation(projectId)
      return
    }
    setSelectedId(projectId)
  }
  if (selectedId) {
    return (
      <ProjectDetailPage
        projectId={selectedId}
        onBack={() => setSelectedId(null)}
        onProjectGone={() => {
          setSelectedId(null)
          projects.refresh()
        }}
      />
    )
  }

  const openApprovals = new Map<string, number>()
  for (const approval of pendingApprovals.data ?? []) {
    if (!approval.projectId) continue
    openApprovals.set(approval.projectId, (openApprovals.get(approval.projectId) ?? 0) + 1)
  }

  return (
    <Page>
      <PageHeader
        title="项目"
        subtitle="项目是记忆、任务与协作的隔离边界。主 Bot 立项并主导项目，项目内用户对话只由主 Bot 承接，工作 Bot 通过任务反馈参与。"
        actions={
          <>
            <HealthPill />
            <button className="ea-btn" onClick={projects.refresh} disabled={projects.loading}><RefreshIcon size={14} /> 刷新</button>
            <button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}><PlusIcon size={14} /> 新建项目</button>
          </>
        }
      />

      {projects.degraded ? <DegradedBanner error={projects.error} what="项目" /> : null}
      {projects.error && !projects.degraded ? <ErrorBanner message={projects.error} onRetry={projects.refresh} /> : null}

      <div className="ea-toolbar">
        <div className="ea-toolbar-left">
          <SearchInput value={query} onChange={setQuery} placeholder="搜索项目名称或目标" />
          <div className="ea-chip-row">
            {STATUS_FILTERS.map(item => (
              <button
                key={item.key}
                className={`ea-chip ea-chip-button${status === item.key ? ' ea-chip-active' : ''}`}
                onClick={() => setStatus(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            className={`ea-chip ea-chip-button${scope === 'mine' ? ' ea-chip-active' : ''}`}
            onClick={() => setScope(scope === 'mine' ? null : 'mine')}
          >
            我创建的
          </button>
        </div>
        <div className="ea-toolbar-right">
          <span className="ea-muted">{items.length} 个项目</span>
        </div>
      </div>

      {projects.loading && (projects.data ?? []).length === 0 ? (
        <LoadingBlock label="加载项目…" rows={3} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ProjectsIcon size={28} />}
          title={query || status !== 'all' ? '没有匹配的项目' : '还没有项目'}
          description={
            query || status !== 'all'
              ? '换个关键词或状态筛选。'
              : '直接新建一个项目，或在主 Bot 的个人对话里说「把这个做成一个项目」，由主 Bot 立项并邀请工作 Bot。'
          }
          action={<button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}><PlusIcon size={14} /> 新建项目</button>}
        />
      ) : (
        <div className="ea-grid ea-grid-2 ea-project-grid">
          {items.map((project) => {
            const memberCount = project.memberBotIds.length
            const approvals = openApprovals.get(project.id) ?? project.summaries.openApprovals
            return (
              <Card className="ea-project-card" key={project.id}>
                <button className="ea-project-card-main" onClick={() => openProject(project.id)}>
                  <div className="ea-project-card-head">
                    <div>
                      <h2 className="ea-name">{project.name}</h2>
                      <div className="ea-project-card-meta">
                        <ProjectStatusBadge status={project.status} />
                        {approvals > 0 ? <Badge tone="warn">{approvals} 个待审批</Badge> : null}
                        <span className="ea-muted"><TimeAgo iso={project.summaries.lastActivityAt ?? project.updatedAt} /></span>
                      </div>
                    </div>
                    <div className="ea-project-progress">
                      <div className="ea-stat-value ea-stat-value-sm">{project.summaries.doneCount}/{project.summaries.taskCount}</div>
                      <Progress value={project.summaries.doneCount} max={project.summaries.taskCount || 1} />
                    </div>
                  </div>
                  <p className="ea-project-goal">{project.goal}</p>
                  <div className="ea-project-foot">
                    <span className="ea-muted">{memberCount} 位成员</span>
                    <MetaDot />
                    <span className="ea-muted">本体 {project.ontologyDomain}</span>
                    <MetaDot />
                    <span className="ea-muted">更新 {relativeTime(project.summaries.lastActivityAt ?? project.updatedAt)}</span>
                  </div>
                </button>
              </Card>
            )
          })}
        </div>
      )}

      <NewProjectModal
        open={creating}
        bots={bots.data ?? []}
        onClose={() => setCreating(false)}
        onCreated={(project) => {
          setCreating(false)
          toast.push('ok', `项目「${project.name}」已创建`)
          projects.refresh()
          openProject(project.id)
        }}
        onError={message => toast.push('err', message)}
      />
    </Page>
  )
}

function NewProjectModal({
  open,
  bots,
  onClose,
  onCreated,
  onError,
}: {
  open: boolean
  bots: Bot[]
  onClose: () => void
  onCreated: (project: Project) => void
  onError: (message: string) => void
}): ReactNode {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [scope, setScope] = useState('')
  const [criteria, setCriteria] = useState('')
  const [members, setMembers] = useState<string[]>([])
  const [ontologyDomain, setOntologyDomain] = useState('project-delivery')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | undefined>()

  const toggleMember = (botId: string) => {
    setMembers(current => current.includes(botId) ? current.filter(id => id !== botId) : [...current, botId])
  }

  const submit = async () => {
    if (!name.trim() || !goal.trim()) return
    setPending(true)
    setError(undefined)
    try {
      const body: ProjectCreate = {
        name: name.trim(),
        goal: goal.trim(),
        scope,
        successCriteria: criteria.split('\n').map(line => line.trim()).filter(Boolean),
        memberBotIds: members,
        ontologyDomain: ontologyDomain.trim() || undefined,
        createdBy: 'user',
      }
      const project = await projectsApi.create(body)
      setName('')
      setGoal('')
      setScope('')
      setCriteria('')
      setMembers([])
      onCreated(project)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setError(message)
      onError(message)
    } finally {
      setPending(false)
    }
  }

  const workerBots = bots.filter(bot => bot.kind === 'worker')

  return (
    <Modal
      open={open}
      title="新建项目"
      subtitle="项目创建后会自动生成工作区，并把主 Bot 绑定为项目对话承接者。"
      onClose={onClose}
      width={680}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={() => void submit()} disabled={!name.trim() || !goal.trim() || pending}>
            {pending ? '创建中…' : '创建项目'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <Field label="项目名称" required>
          <TextInput value={name} onChange={setName} placeholder="如：客户交付自动化试点" />
        </Field>
        <Field label="项目目标" required hint="用一句话说明要达成什么，主 Bot 会据此拆解任务。">
          <TextArea value={goal} onChange={setGoal} rows={3} />
        </Field>
        <Field label="范围 / 不做的事">
          <TextArea value={scope} onChange={setScope} rows={2} />
        </Field>
        <Field label="成功标准（每行一条）">
          <TextArea value={criteria} onChange={setCriteria} rows={3} placeholder={'交付周期缩短 50%\n试点客户验收通过'} />
        </Field>
        <div className="ea-form-grid">
          <Field label="本体域">
            <Select
              value={ontologyDomain}
              onChange={setOntologyDomain}
              options={[
                { value: 'project-delivery', label: 'project-delivery（项目交付）' },
                { value: '', label: '不绑定' },
              ]}
            />
          </Field>
        </div>
        <Field label="成员 Bot（可稍后在设置里调整）">
          <div className="ea-member-list ea-member-list-compact">
            {workerBots.length === 0 ? <p className="ea-muted">还没有工作 Bot。可先在「机器人」页创建。</p> : workerBots.map(bot => (
              <label className="ea-member-row" key={bot.id}>
                <Avatar name={bot.name} kind={bot.kind} size="sm" />
                <div className="ea-member-main">
                  <div className="ea-row-title">{bot.name}</div>
                  <div className="ea-row-sub">{bot.role}</div>
                </div>
                <input
                  type="checkbox"
                  checked={members.includes(bot.id)}
                  onChange={() => toggleMember(bot.id)}
                />
              </label>
            ))}
          </div>
        </Field>
        {error ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  )
}
