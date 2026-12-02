/** 项目对话：统一时间线（用户 / 主 Bot / 工作 Bot 反馈卡 / 系统事件）+ 唯一消息入口。 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Bot, Feedback, FeedItem, MessageReceipt, Project, Task } from '@ea/shared'
import { API_BASE, projectsApi } from '../api.ts'
import { relativeTime, shortId, useMutate, type ResourceState } from '../data.ts'
import { useToast } from '../toast.ts'
import {
  Avatar,
  Badge,
  EmptyState,
  FeedbackStatusBadge,
  LoadingBlock,
  ReceiptBadge,
  Segmented,
  TextArea,
  TimeAgo,
} from '../components.ts'
import { AlertIcon, LinkIcon, SendIcon, ZapIcon } from '../icons.ts'
import { ProjectTaskRunBar } from '../project/ProjectTaskRunBar.tsx'
import { BotGlyph } from '../components/BotGlyph.tsx'

export type SourceFilter = 'all' | 'user' | 'lead' | 'worker' | 'system'

function itemKind(item: FeedItem): SourceFilter {
  if (item.type === 'feedback') return 'worker'
  if (item.type === 'system') return 'system'
  const author = item.message.authorType
  if (author === 'user') return 'user'
  if (author === 'lead') return 'lead'
  if (author === 'system') return 'system'
  return 'worker'
}

function itemCreatedAt(item: FeedItem): string | undefined {
  if (item.type === 'message') return item.message.createdAt
  if (item.type === 'feedback') return item.feedback.createdAt
  const event = item.event as Record<string, unknown>
  return typeof event.at === 'string' ? event.at : typeof event.createdAt === 'string' ? event.createdAt : undefined
}

function normalizeFeed(items: FeedItem[]): FeedItem[] {
  if (items.length < 2) return items
  const first = itemCreatedAt(items[0]!)
  const last = itemCreatedAt(items[items.length - 1]!)
  if (!first || !last) return items
  const firstTime = Date.parse(first)
  const lastTime = Date.parse(last)
  if (Number.isNaN(firstTime) || Number.isNaN(lastTime)) return items
  return firstTime > lastTime ? [...items].reverse() : items
}

const SYSTEM_LABELS: Record<string, string> = {
  'task.state_changed': '任务状态变化',
  'task.dispatch': '任务派发',
  'project.created': '项目创建',
  'approval.created': '审批请求',
  'approval.decided': '审批结果',
  'receipt.delivered': '消息已投递',
  'receipt.handled': '消息已处理',
  'task.interrupted': '任务被停止',
  'task.revised': '任务书修订',
  'task.steered': '追加指令',
  'task.reassigned': '任务重派',
}

function describeSystemEvent(event: Record<string, unknown>): { title: string; detail: string } {
  const kind = typeof event.kind === 'string' ? event.kind : typeof event.type === 'string' ? event.type : typeof event.action === 'string' ? event.action : 'system'
  const title = SYSTEM_LABELS[kind] ?? kind
  const parts: string[] = []
  const message = typeof event.message === 'string' ? event.message : typeof event.reason === 'string' ? event.reason : undefined
  if (message) parts.push(message)
  if (typeof event.from === 'string' && typeof event.to === 'string') parts.push(`${event.from} → ${event.to}`)
  if (typeof event.taskId === 'string') parts.push(`任务 ${shortId(event.taskId)}`)
  if (typeof event.approvalId === 'string') parts.push(`审批 ${shortId(event.approvalId)}`)
  if (typeof event.messageId === 'string') parts.push(`消息 ${shortId(event.messageId)}`)
  if (typeof event.actor === 'string') parts.push(`操作者 ${event.actor}`)
  if (typeof event.risk === 'string') parts.push(`风险 ${event.risk}`)
  if (parts.length === 0) {
    const keys = Object.keys(event).filter(key => !['kind', 'type', 'action', 'at', 'createdAt'].includes(key))
    parts.push(keys.slice(0, 4).map(key => `${key}=${String(event[key])}`).join(' · '))
  }
  return { title, detail: parts.join(' · ') }
}

function authorInfo(authorType: string, authorId: string | undefined, bots: Bot[]): { name: string; role: string; kind: 'lead' | 'worker' | 'user' | 'system' } {
  if (authorType === 'user') return { name: '你', role: '用户', kind: 'user' }
  if (authorType === 'system') return { name: '系统', role: '系统事件', kind: 'system' }
  const bot = authorId ? bots.find(item => item.id === authorId) : undefined
  if (authorType === 'lead') return { name: bot?.name ?? '主 Bot', role: '主 Bot · 承接项目对话', kind: 'lead' }
  return { name: bot?.name ?? authorId ?? '工作 Bot', role: '工作 Bot · 执行反馈', kind: 'worker' }
}

/** One task's worker run projected under the lead's dispatch message. */
function TaskRunBlock({ task, feedback, bot, onOpen }: { task: Task; feedback: Feedback[]; bot?: Bot; onOpen: () => void }): ReactNode {
  const latest = feedback[feedback.length - 1]
  const status = task.status === 'planning' ? '制定计划' : task.status === 'running' ? '执行中' : task.status === 'review' ? '待验收' : task.status === 'done' ? '已交付' : task.status === 'failed' ? '失败' : task.status === 'waiting_input' ? '等待输入' : '待开始'
  const artifacts = [...new Set([...(task.artifacts ?? []), ...(task.result?.artifacts ?? [])])]
  return (
    <div className="ea-taskrun">
      <div className="ea-taskrun-head">
        <span className="ea-taskrun-avatar"><BotGlyph color={bot?.avatarColor ?? '#7b61ff'} size={22} /></span>
        <strong>{bot?.name ?? task.assigneeBotId ?? '工作 Bot'}</strong>
        <span className="ea-taskrun-status">{status}</span>
        <button type="button" className="ea-taskrun-open" onClick={onOpen}>查看任务</button>
      </div>
      <div className="ea-taskrun-title">{task.title}</div>
      {latest ? <div className="ea-taskrun-last">{latest.content.slice(0, 240)}</div> : null}
      {artifacts.length > 0 ? (
        <div className="ea-taskrun-artifacts">
          {artifacts.slice(0, 4).map(path => (
            <button type="button" className="ea-taskrun-file" key={path} onClick={() => window.open(`${API_BASE}/api/artifacts/file?path=${encodeURIComponent(path)}`, '_blank', 'noopener,noreferrer')}>
              ▤ {path.split('/').pop() ?? path}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function ProjectTimeline({
  project,
  bots,
  tasks,
  feed,
  receipts,
  onReceipt,
  onOpenTasks,
}: {
  project: Project
  bots: Bot[]
  tasks: Task[]
  feed: ResourceState<FeedItem[]>
  receipts: Record<string, MessageReceipt>
  onReceipt: (receipt: MessageReceipt) => void
  onOpenTasks: () => void
}): ReactNode {
  const toast = useToast()
  const { pending, run } = useMutate()
  const [filter, setFilter] = useState<SourceFilter>('all')
  const [draft, setDraft] = useState('')
  const [quote, setQuote] = useState<Feedback | null>(null)
  const [older, setOlder] = useState<FeedItem[]>([])
  const [loadingOlder, setLoadingOlder] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const items = useMemo(() => [...older, ...normalizeFeed(feed.data ?? [])], [older, feed.data])
  const counts = useMemo(() => {
    const result: Record<SourceFilter, number> = { all: items.length, user: 0, lead: 0, worker: 0, system: 0 }
    for (const item of items) result[itemKind(item)] += 1
    return result
  }, [items])
  const allFeedback = items.flatMap(item => item.type === 'feedback' ? [item.feedback] : [])
  const feedbackByTask = new Map<string, Feedback[]>()
  for (const entry of allFeedback) {
    if (entry.taskId === undefined) continue
    const list = feedbackByTask.get(entry.taskId) ?? []
    list.push(entry)
    feedbackByTask.set(entry.taskId, list)
  }
  const groupedTaskIds = new Set<string>()
  const runsByMessage = new Map<string, Task[]>()
  const trailingRuns: Task[] = []
  const leadMessages = items.flatMap(item => item.type === 'message' && item.message.authorType === 'lead' ? [item.message] : [])
  for (const task of tasks) {
    const feedback = feedbackByTask.get(task.id) ?? []
    if (feedback.length === 0 && task.status !== 'running' && task.status !== 'waiting_input' && task.status !== 'review') continue
    groupedTaskIds.add(task.id)
    const after = leadMessages.find(message => message.createdAt >= task.createdAt)
    if (after === undefined) trailingRuns.push(task)
    else runsByMessage.set(after.id, [...(runsByMessage.get(after.id) ?? []), task])
  }
  const visible = (filter === 'all' ? items : items.filter(item => itemKind(item) === filter))
    .filter(item => !(item.type === 'feedback' && item.feedback.taskId !== undefined && groupedTaskIds.has(item.feedback.taskId)))

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [visible.length, feed.loading])

  const send = () => {
    const content = draft.trim()
    if (!content) return
    void run('send', () => projectsApi.message(project.id, {
      content,
      ...(quote ? { replyToFeedbackId: quote.id } : {}),
    }), {
      onSuccess: (result) => {
        onReceipt(result.receipt)
        feed.setData((current) => {
          const list = normalizeFeed(current ?? [])
          if (list.some(item => item.type === 'message' && item.message.id === result.message.id)) return list
          return [...list, { type: 'message', message: result.message }]
        })
        setDraft('')
        setQuote(null)
        toast.push('ok', `消息已投递主 Bot（回执：${result.receipt.status}）`)
        window.setTimeout(() => feed.refresh(), 1200)
      },
      onError: message => toast.push('err', message),
    })
  }

  const loadOlder = async () => {
    const first = items.find(item => item.type === 'message')
    const before = first && first.type === 'message' ? first.message.createdAt : undefined
    if (!before) return
    setLoadingOlder(true)
    try {
      const page = await projectsApi.feed(project.id, { limit: 100, before })
      const normalized = normalizeFeed(page as FeedItem[])
      setOlder((current) => {
        const seen = new Set(current.map(item => JSON.stringify(item)).concat(items.map(item => JSON.stringify(item))))
        return [...normalized.filter(item => !seen.has(JSON.stringify(item))), ...current]
      })
    } catch (error) {
      toast.push('err', error instanceof Error ? error.message : String(error))
    } finally {
      setLoadingOlder(false)
    }
  }

  const feedbackForQuote = quote
  const composerDisabled = feed.degraded

  return (
    <div className="ea-timeline-layout">
      <div className="ea-timeline-toolbar">
        <Segmented
          value={filter}
          onChange={value => setFilter(value as SourceFilter)}
          items={[
            { key: 'all', label: `全部 ${counts.all}` },
            { key: 'user', label: `用户 ${counts.user}` },
            { key: 'lead', label: `主 Bot ${counts.lead}` },
            { key: 'worker', label: `工作 Bot ${counts.worker}` },
            { key: 'system', label: `系统 ${counts.system}` },
          ]}
        />
        <span className="ea-muted ea-timeline-hint">
          {feed.loading ? '同步中…' : `更新 ${relativeTime(new Date().toISOString())}`} · 每 4s 轮询
        </span>
      </div>

      <div className="ea-timeline-scroll" ref={scrollRef}>
        {items.length >= 100 ? (
          <div className="ea-timeline-older">
            <button className="ea-btn ea-btn-sm" onClick={() => void loadOlder()} disabled={loadingOlder}>
              {loadingOlder ? '加载中…' : '加载更早的消息'}
            </button>
          </div>
        ) : null}

        {feed.loading && items.length === 0 ? (
          <LoadingBlock label="加载项目对话…" />
        ) : visible.length === 0 ? (
          <EmptyState
            title={filter === 'all' ? '项目还没有对话' : '当前筛选下没有内容'}
            description={
              filter === 'all'
                ? '在下方输入框给主 Bot 派活或提问。工作 Bot 的阶段反馈会以卡片直接进入这条时间线，不需要主 Bot 转述。'
                : '切换到「全部」查看完整时间线。'
            }
          />
        ) : (
          <>
            {visible.map((item, index) => (
              <Fragment key={`${index}-${itemCreatedAt(item) ?? ''}`}>
                <FeedRow
                  item={item}
                  bots={bots}
                  tasks={tasks}
                  receipts={receipts}
                  onQuote={(feedback) => {
                    setQuote(feedback)
                    document.querySelector<HTMLTextAreaElement>('.ea-composer textarea')?.focus()
                  }}
                  onAck={(feedback) => {
                    void run(`ack-${feedback.id}`, () => projectsApi.ackFeedback(project.id, feedback.id), {
                      onSuccess: (updated) => {
                        feed.setData(current => (current ?? []).map(entry => entry.type === 'feedback' && entry.feedback.id === updated.id ? { type: 'feedback', feedback: updated } : entry))
                        toast.push('ok', '反馈已标记处理')
                      },
                      onError: message => toast.push('err', message),
                    })
                  }}
                  ackPending={pending === `ack-${item.type === 'feedback' ? item.feedback.id : ''}`}
                />
                {item.type === 'message' ? (runsByMessage.get(item.message.id) ?? []).map(task => (
                  <TaskRunBlock
                    key={task.id}
                    task={task}
                    feedback={feedbackByTask.get(task.id) ?? []}
                    bot={bots.find(bot => bot.id === task.assigneeBotId)}
                    onOpen={onOpenTasks}
                  />
                )) : null}
              </Fragment>
            ))}
            {trailingRuns.map(task => (
              <TaskRunBlock
                key={task.id}
                task={task}
                feedback={feedbackByTask.get(task.id) ?? []}
                bot={bots.find(bot => bot.id === task.assigneeBotId)}
                onOpen={onOpenTasks}
              />
            ))}
          </>
        )}
        {feed.error && !feed.degraded ? <div className="ea-timeline-error">同步失败：{feed.error}（保留上次快照）</div> : null}
      </div>

      <ProjectTaskRunBar tasks={tasks} members={bots} onOpenTasks={onOpenTasks} />
      <div className="ea-composer">
        {feedbackForQuote ? (
          <div className="ea-quote">
            <div className="ea-quote-head">
              <LinkIcon size={13} />
              <span>引用反馈 {shortId(feedbackForQuote.id)}</span>
              <button className="ea-icon-btn" onClick={() => setQuote(null)} aria-label="取消引用">×</button>
            </div>
            <div className="ea-quote-body">{feedbackForQuote.content.slice(0, 180)}{feedbackForQuote.content.length > 180 ? '…' : ''}</div>
          </div>
        ) : null}
        {composerDisabled ? (
          <div className="ea-composer-disabled">
            <AlertIcon size={15} />
            <span>Host 对话接口尚未接入，发送已禁用（当前为演示数据）。</span>
            <button className="ea-btn ea-btn-sm" onClick={feed.refresh}>重试连接</button>
          </div>
        ) : (
          <>
            <div className="ea-composer-row">
              <TextArea
                value={draft}
                onChange={setDraft}
                rows={3}
                placeholder="给主 Bot 发消息：派活、提问、调整方向…（⌘/Ctrl + Enter 发送）"
              />
              <button className="ea-btn ea-btn-primary ea-send-btn" onClick={send} disabled={!draft.trim() || pending === 'send'}>
                <SendIcon size={14} /> {pending === 'send' ? '发送中…' : '发送'}
              </button>
            </div>
            <div className="ea-composer-hint">
              消息只投递给项目主 Bot；工作 Bot 不会收到项目对话，它们的反馈会作为卡片出现在上方。
              {feedbackForQuote ? ' 已附带 replyToFeedbackId。' : ''}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function FeedRow({
  item,
  bots,
  tasks,
  receipts,
  onQuote,
  onAck,
  ackPending,
}: {
  item: FeedItem
  bots: Bot[]
  tasks: Task[]
  receipts: Record<string, MessageReceipt>
  onQuote: (feedback: Feedback) => void
  onAck: (feedback: Feedback) => void
  ackPending: boolean
}): ReactNode {
  if (item.type === 'system') {
    const event = item.event as Record<string, unknown>
    const { title, detail } = describeSystemEvent(event)
    return (
      <div className="ea-system-event">
        <ZapIcon size={13} />
        <span className="ea-system-title">{title}</span>
        {detail ? <span className="ea-system-detail">{detail}</span> : null}
        <TimeAgo iso={typeof event.at === 'string' ? event.at : undefined} />
      </div>
    )
  }

  if (item.type === 'feedback') {
    const feedback = item.feedback
    const author = bots.find(bot => bot.id === feedback.authorBotId)
    const task = feedback.taskId ? tasks.find(entry => entry.id === feedback.taskId) : undefined
    return (
      <article className={`ea-feedback-item${feedback.requiresAttention ? ' ea-feedback-attention' : ''}`}>
        <header className="ea-feedback-item-head">
          <Avatar name={author?.name ?? feedback.authorBotId} kind="worker" size="sm" />
          <div className="ea-feedback-item-author">
            <strong>{author?.name ?? feedback.authorBotId}</strong>
            <span className="ea-muted">工作 Bot 反馈</span>
          </div>
          <div className="ea-feedback-item-badges">
            <FeedbackKindBadgeLocal kind={feedback.kind} />
            <FeedbackStatusBadge status={feedback.status} />
            {feedback.requiresAttention ? <Badge tone="warn">需要关注</Badge> : null}
          </div>
          <TimeAgo iso={feedback.createdAt} />
        </header>
        <div className="ea-feedback-item-content">{feedback.content}</div>
        {task ? (
          <div className="ea-feedback-item-task">
            关联任务：<span>{task.title}</span>
          </div>
        ) : null}
        {feedback.evidence.length > 0 ? (
          <div className="ea-chip-row">
            {feedback.evidence.map(evidence => <code className="ea-code" key={evidence}>{evidence}</code>)}
          </div>
        ) : null}
        <footer className="ea-feedback-item-actions">
          <button className="ea-btn ea-btn-xs" onClick={() => onQuote(feedback)}>引用回复</button>
          {feedback.status !== 'handled' && feedback.status !== 'closed' ? (
            <button className="ea-btn ea-btn-xs" onClick={() => onAck(feedback)} disabled={ackPending}>
              {ackPending ? '处理中…' : '标记已处理'}
            </button>
          ) : null}
        </footer>
      </article>
    )
  }

  const message = item.message
  const author = authorInfo(message.authorType, message.authorId, bots)
  const receipt = receipts[message.id]
  const task = message.taskId ? tasks.find(entry => entry.id === message.taskId) : undefined
  return (
    <div className={`ea-timeline-item ea-timeline-${author.kind}`}>
      <Avatar name={author.name} kind={author.kind === 'system' ? 'system' : author.kind} size="sm" />
      <div className="ea-timeline-body">
        <div className="ea-timeline-head">
          <strong>{author.name}</strong>
          <span className="ea-muted">{author.role}</span>
          <TimeAgo iso={message.createdAt} />
        </div>
        <div className={`ea-bubble ea-bubble-${author.kind}`}>{message.content}</div>
        {task ? <div className="ea-timeline-task">关联任务：{task.title}</div> : null}
        {receipt ? (
          <div className={`ea-receipt-row ea-receipt-row-${receipt.status}`}>
            <ReceiptBadge status={receipt.status} title={receipt.error ?? undefined} />
            <span className="ea-muted">
              投递给主 Bot · 尝试 {receipt.attempts} 次
              {receipt.error ? ` · ${receipt.error}` : ''}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Local badge wrapper keeps the imports tight for the feedback card only. */
function FeedbackKindBadgeLocal({ kind }: { kind: string }): ReactNode {
  const map: Record<string, { label: string; tone: 'default' | 'ok' | 'warn' | 'danger' | 'info' | 'purple' | 'muted' | 'accent' }> = {
    progress: { label: '进展', tone: 'info' },
    blocker: { label: '阻塞', tone: 'danger' },
    delivery: { label: '交付', tone: 'ok' },
    review_request: { label: '验收请求', tone: 'purple' },
    handoff: { label: '交接', tone: 'default' },
    peer_review: { label: '互审', tone: 'default' },
  }
  const value = map[kind] ?? { label: kind, tone: 'default' as const }
  return <Badge tone={value.tone}>{value.label}</Badge>
}
