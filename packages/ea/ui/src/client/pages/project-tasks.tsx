/** 项目任务：看板 / 列表、新建任务、任务详情抽屉与控制按钮。 */
import { useMemo, useState, type ReactNode } from 'react'
import type { Bot, Feedback, FeedItem, Project, Task, TaskPriority, TaskStatus } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { relativeTime, shortId, useMutate, type ResourceState } from '../data.ts'
import { useToast } from '../toast.ts'
import {
  Avatar,
  Badge,
  Drawer,
  EmptyState,
  Field,
  LoadingBlock,
  Modal,
  SearchInput,
  Segmented,
  Select,
  TaskStatusBadge,
  TextArea,
  TextInput,
  TimeAgo,
} from '../components.ts'
import { TaskDetailContent } from '../task-detail.ts'
import { BoardIcon, EditIcon, ListIcon, PlusIcon } from '../icons.ts'

const BOARD_COLUMNS: Array<{ key: TaskStatus; label: string }> = [
  { key: 'todo', label: '待办' },
  { key: 'ready', label: '就绪' },
  { key: 'running', label: '进行中' },
  { key: 'planning', label: '制定计划' },
  { key: 'waiting_input', label: '等待输入' },
  { key: 'review', label: '待验收' },
  { key: 'done', label: '已完成' },
]

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: '低',
  normal: '普通',
  high: '高',
  urgent: '紧急',
}

function priorityTone(priority: TaskPriority): 'muted' | 'default' | 'warn' | 'danger' {
  if (priority === 'urgent') return 'danger'
  if (priority === 'high') return 'warn'
  if (priority === 'low') return 'muted'
  return 'default'
}

export function ProjectTasks({
  project,
  members,
  tasks,
  feed,
  tasksState,
  onRefresh,
}: {
  project: Project
  members: Bot[]
  tasks: Task[]
  feed: ResourceState<FeedItem[]>
  tasksState: ResourceState<Task[]>
  onRefresh: () => void
}): ReactNode {
  const toast = useToast()
  const [view, setView] = useState<'board' | 'list'>('board')
  const [query, setQuery] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const feedbacks = useMemo<Feedback[]>(
    () => (feed.data ?? []).flatMap(item => item.type === 'feedback' ? [item.feedback] : []),
    [feed.data],
  )

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return tasks.filter((task) => {
      if (keyword && !task.title.toLowerCase().includes(keyword) && !task.brief.toLowerCase().includes(keyword)) return false
      if (assigneeFilter !== 'all' && task.assigneeBotId !== assigneeFilter) return false
      if (statusFilter !== 'all' && task.status !== statusFilter) return false
      return true
    })
  }, [tasks, query, assigneeFilter, statusFilter])

  const selectedTask = selectedId ? tasks.find(task => task.id === selectedId) ?? null : null
  const gates = tasks.filter(task => task.kind === 'gate')
  const abnormal = filtered.filter(task => task.status === 'failed' || task.status === 'cancelled')

  return (
    <div className="ea-tasks-view">
      <div className="ea-toolbar">
        <div className="ea-toolbar-left">
          <Segmented
            value={view}
            onChange={value => setView(value as 'board' | 'list')}
            items={[
              { key: 'board', label: <><BoardIcon size={13} /> 看板</> },
              { key: 'list', label: <><ListIcon size={13} /> 列表</> },
            ]}
          />
          <SearchInput value={query} onChange={setQuery} placeholder="搜索任务标题或任务书" />
          <Select
            value={assigneeFilter}
            onChange={setAssigneeFilter}
            options={[{ value: 'all', label: '全部负责人' }, ...members.map(member => ({ value: member.id, label: member.name }))]}
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: '全部状态' },
              ...BOARD_COLUMNS.map(column => ({ value: column.key, label: column.label })),
              { value: 'failed', label: '失败' },
              { value: 'cancelled', label: '已取消' },
            ]}
          />
        </div>
        <div className="ea-toolbar-right">
          <span className="ea-muted">{filtered.length} / {tasks.length} 个任务</span>
          <button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}>
            <PlusIcon size={14} /> 新建任务
          </button>
        </div>
      </div>

      {gates.length > 0 ? (
        <div className="ea-gate-strip">
          <div className="ea-gate-strip-head">
            <span>验收门</span>
            <span className="ea-muted">{gates.filter(gate => gate.status === 'done').length} / {gates.length} 已通过</span>
          </div>
          <div className="ea-gate-strip-body">
            {gates.map(gate => (
              <button type="button" className="ea-gate-chip" key={gate.id} onClick={() => setSelectedId(gate.id)}>
                <span className="ea-gate-chip-title">{gate.title}</span>
                <span className="ea-gate-chip-meta">
                  <TaskStatusBadge status={gate.status} />
                  {gate.reviewState === 'rework' ? <Badge tone="warn">返工</Badge> : null}
                  <span className="ea-muted">依赖 {gate.dependsOn.length} · 产物 {gate.result?.artifacts?.length ?? 0}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {tasksState.loading && tasks.length === 0 ? (
        <LoadingBlock label="加载任务…" />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="还没有任务"
          description="任务由主 Bot 拆解派发，也可以在这里手动创建。创建后由负责人 Bot 领取执行，进展会以反馈卡进入项目时间线。"
          action={<button className="ea-btn ea-btn-primary" onClick={() => setCreating(true)}><PlusIcon size={14} /> 新建任务</button>}
        />
      ) : view === 'board' ? (
        <>
          <div className="ea-board">
            {BOARD_COLUMNS.map((column) => {
              const columnTasks = filtered.filter(task => task.status === column.key)
              return (
                <div className="ea-board-column" key={column.key}>
                  <div className="ea-board-column-head">
                    <span>{column.label}</span>
                    <span className="ea-board-count">{columnTasks.length}</span>
                  </div>
                  <div className="ea-board-column-body">
                    {columnTasks.length === 0 ? (
                      <div className="ea-board-empty">暂无</div>
                    ) : (
                      columnTasks.map(task => (
                        <BoardCard
                          key={task.id}
                          task={task}
                          assignee={members.find(member => member.id === task.assigneeBotId)}
                          onClick={() => setSelectedId(task.id)}
                        />
                      ))
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          {abnormal.length > 0 ? (
            <div className="ea-abnormal">
              <span className="ea-muted">失败 / 已取消：</span>
              {abnormal.map(task => (
                <button className="ea-chip ea-chip-button" key={task.id} onClick={() => setSelectedId(task.id)}>
                  {task.title} <TaskStatusBadge status={task.status} />
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div className="ea-table-wrap">
          <table className="ea-table">
            <thead>
              <tr>
                <th>任务</th>
                <th>负责人</th>
                <th>状态</th>
                <th>优先级</th>
                <th>验收标准</th>
                <th>更新</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((task) => {
                const assignee = members.find(member => member.id === task.assigneeBotId)
                return (
                  <tr key={task.id} className="ea-row-clickable" onClick={() => setSelectedId(task.id)}>
                    <td>
                      <div className="ea-table-title">{task.title}</div>
                      <div className="ea-table-sub ea-mono">{shortId(task.id)}</div>
                    </td>
                    <td>{assignee ? <span className="ea-inline-user"><Avatar name={assignee.name} kind={assignee.kind} size="sm" />@{assignee.name}</span> : <span className="ea-muted">未指派</span>}</td>
                    <td><TaskStatusBadge status={task.status} /></td>
                    <td><Badge tone={priorityTone(task.priority)}>{PRIORITY_LABEL[task.priority]}</Badge></td>
                    <td className="ea-muted">{task.acceptance.length} 条</td>
                    <td><TimeAgo iso={task.updatedAt} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        open={selectedTask !== null}
        title={selectedTask?.title ?? '任务详情'}
        subtitle={selectedTask ? `${project.name} · ${shortId(selectedTask.id)} · 更新 ${relativeTime(selectedTask.updatedAt)}` : undefined}
        onClose={() => setSelectedId(null)}
        width={620}
      >
        {selectedTask ? (
          <TaskDetailContent
            task={selectedTask}
            project={project}
            members={members.map(member => ({ id: member.id, name: member.name, kind: member.kind }))}
            feedbacks={feedbacks}
            degraded={tasksState.degraded}
            onRefresh={() => {
              onRefresh()
              feed.refresh()
            }}
          />
        ) : null}
      </Drawer>

      <CreateTaskModal
        open={creating}
        project={project}
        members={members}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false)
          toast.push('ok', '任务已创建')
          onRefresh()
          feed.refresh()
        }}
        onError={message => toast.push('err', message)}
      />
    </div>
  )
}

function BoardCard({
  task,
  assignee,
  onClick,
}: {
  task: Task
  assignee?: Bot
  onClick: () => void
}): ReactNode {
  return (
    <button className="ea-board-card" onClick={onClick}>
      <div className="ea-board-card-title">{task.title}</div>
      <div className="ea-board-card-meta">
        {task.kind === 'gate' ? <Badge tone="accent">验收门</Badge> : null}
        {task.kind === 'integration' ? <Badge tone="info">集成</Badge> : null}
        {task.kind === 'gate' && task.reviewState === 'rework' ? <Badge tone="warn">门禁返工</Badge> : null}
        <Badge tone={priorityTone(task.priority)}>{PRIORITY_LABEL[task.priority]}</Badge>
        {task.status === 'planning' ? <Badge tone="info">制定计划</Badge> : task.status === 'running' ? <Badge tone="accent">已接棒</Badge> : null}
        {task.status === 'waiting_input' ? <Badge tone="warn">等输入</Badge> : null}
        {task.reworkCount > 0 ? <Badge tone="warn">返工 {task.reworkCount}</Badge> : null}
      </div>
      <div className="ea-board-card-foot">
        {assignee ? <span className="ea-inline-user"><Avatar name={assignee.name} kind={assignee.kind} size="sm" />@{assignee.name} · {assignee.role}</span> : <span className="ea-muted">未指派</span>}
        <TimeAgo iso={task.updatedAt} />
      </div>
    </button>
  )
}

function CreateTaskModal({
  open,
  project,
  members,
  onClose,
  onCreated,
  onError,
}: {
  open: boolean
  project: Project
  members: Bot[]
  onClose: () => void
  onCreated: () => void
  onError: (message: string) => void
}): ReactNode {
  const { pending, run } = useMutate()
  const [title, setTitle] = useState('')
  const [brief, setBrief] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [assignee, setAssignee] = useState(members.find(member => member.kind === 'worker')?.id ?? members[0]?.id ?? '')
  const [priority, setPriority] = useState<TaskPriority>('normal')
  const [error, setError] = useState<string | undefined>()

  const submit = () =>
    run('create', () => projectsApi.taskCreate(project.id, {
      title: title.trim(),
      brief: brief.trim(),
      acceptance: acceptance.split('\n').map(line => line.trim()).filter(Boolean),
      assigneeBotId: assignee || undefined,
      priority,
      createdBy: 'user',
    }), {
      onSuccess: () => {
        setTitle('')
        setBrief('')
        setAcceptance('')
        setError(undefined)
        onCreated()
      },
      onError: (message) => {
        setError(message)
        onError(message)
      },
    })

  return (
    <Modal
      open={open}
      title="新建任务"
      subtitle={`${project.name} · 主 Bot 与工作 Bot 均可执行；由主 Bot 验收`}
      onClose={onClose}
      width={640}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={() => void submit()} disabled={!title.trim() || !brief.trim() || pending === 'create'}>
            {pending === 'create' ? '创建中…' : '创建任务'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <Field label="任务标题" required>
          <TextInput value={title} onChange={setTitle} placeholder="如：整理试点客户访谈记录" />
        </Field>
        <Field label="任务书" required hint="写清楚目标、边界和交付要求。">
          <TextArea value={brief} onChange={setBrief} rows={5} />
        </Field>
        <Field label="验收标准（每行一条）">
          <TextArea value={acceptance} onChange={setAcceptance} rows={3} placeholder={'访谈记录 2 份\n痛点清单\n可自动化环节标注'} />
        </Field>
        <div className="ea-form-grid">
          <Field label="负责人">
            <Select
              value={assignee}
              onChange={setAssignee}
              options={members.map(member => ({ value: member.id, label: `${member.name}（${member.kind === 'lead' ? '主 Bot' : '工作 Bot'}）` }))}
            />
          </Field>
          <Field label="优先级">
            <Select
              value={priority}
              onChange={value => setPriority(value as TaskPriority)}
              options={[
                { value: 'low', label: '低' },
                { value: 'normal', label: '普通' },
                { value: 'high', label: '高' },
                { value: 'urgent', label: '紧急' },
              ]}
            />
          </Field>
        </div>
        {error ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  )
}
