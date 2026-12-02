/** Conversation View for live task state, not a result inbox. */
import { useState, type ReactNode } from 'react'
import type { Delegation, ResultEnvelope } from '@ea/shared'
import { delegationsApi, resultsApi } from '../api.ts'
import { useApiData } from '../data.tsx'
import { Badge, EmptyState, Page, PageHeader } from '../components.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'

type Filter = 'active' | 'attention' | 'done' | 'all'

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'active', label: '进行中' },
  { id: 'attention', label: '待处理' },
  { id: 'done', label: '已完成' },
  { id: 'all', label: '全部' },
]

function statusLabel(status: ResultEnvelope['status']): string {
  switch (status) {
    case 'running': return '进行中'
    case 'review': return '待验收'
    case 'done': return '已完成'
    case 'failed': return '失败'
    default: return '已取消'
  }
}

function statusTone(status: ResultEnvelope['status']): 'ok' | 'warn' | 'muted' | 'danger' {
  if (status === 'done') return 'ok'
  if (status === 'review') return 'warn'
  if (status === 'failed') return 'danger'
  return 'muted'
}

function matches(item: ResultEnvelope, filter: Filter): boolean {
  if (filter === 'active') return item.status === 'running'
  if (filter === 'attention') return item.status === 'review' || item.status === 'failed'
  if (filter === 'done') return item.status === 'done'
  return true
}

/** Task state for one conversation; detail remains in the execution Session. */
export function TaskView({ mainSessionId, onOpenChild }: {
  mainSessionId: string
  onOpenChild: (sessionId: string, label: string, mainSessionId: string) => void
}): ReactNode {
  const [filter, setFilter] = useState<Filter>('active')
  const results = useApiData<ResultEnvelope[]>('ea:task-view', () => resultsApi.list(), { cacheMs: 2_000, pollMs: 5_000 })
  const live = useApiData<Delegation[]>('ea:task-view:live', () => delegationsApi.list(), { cacheMs: 2_000, pollMs: 3_000 })
  const completed = new Map((results.data ?? []).map(item => [item.sourceId, item]))
  const active: ResultEnvelope[] = (live.data ?? [])
    .filter(item => item.audience !== 'internal' && (item.status === 'planning' || item.status === 'running') && !completed.has(item.id))
    .map(item => ({
      id: item.id,
      source: 'delegation' as const,
      sourceId: item.id,
      ...(item.audience === undefined ? {} : { audience: item.audience }),
      ...(item.parentSessionId === undefined ? {} : { parentSessionId: item.parentSessionId }),
      executionSessionId: item.childSessionId,
      botId: item.botId,
      title: item.title,
      status: 'running' as const,
      stage: item.status === 'planning' ? '等待任务计划审核' : (item.reworkCount ?? 0) > 0 ? '返工中' : '执行中',
      ...(item.reworkCount === undefined ? {} : { reworkCount: item.reworkCount }),
      summary: item.summary ?? '',
      artifacts: [],
      evidence: [],
      memoryCandidates: [],
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }))
  const items = [...active, ...(results.data ?? [])]
    .filter(item => item.audience !== 'internal' && !item.title.startsWith('验证：'))
    .filter(item => matches(item, filter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 20)

  return (
    <Page>
      <PageHeader title="任务视图" subtitle="并行任务的运行状态；点开任务可查看执行过程。" />
      <div className="ea-task-filters" role="tablist" aria-label="任务筛选">
        {FILTERS.map(item => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={`ea-task-filter${filter === item.id ? ' is-active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {results.loading && items.length === 0 ? <div className="ea-muted">加载任务…</div> : items.length === 0 ? (
        <EmptyState icon={null} title="当前没有任务" description={filter === 'active' ? '新的委派或项目任务会出现在这里。' : '这个筛选下没有任务。'} />
      ) : (
        <div className="ea-task-list">
          {items.map(item => (
            <button type="button" className="ea-task-row" key={item.id} onClick={() => {
              if (item.executionSessionId === undefined) return
              onOpenChild(item.executionSessionId, `${item.botName ?? item.botId}任务会话`, mainSessionId)
            }}>
              <span className="ea-task-mark" aria-hidden="true"><BotGlyph color={item.botId === 'bot_lead' ? '#2ee59d' : '#7b61ff'} size={30} /></span>
              <span className="ea-task-main">
                <span className="ea-task-title">{item.title}</span>
                <span className="ea-task-sub">{item.botName ?? item.botId}{item.stage === undefined || item.stage === statusLabel(item.status) ? '' : ` · ${item.stage}`}{item.projectId === undefined ? '' : ' · 项目任务'}</span>
              </span>
              <span className="ea-task-side">
                <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
                <span className="ea-task-time">{new Date(item.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Page>
  )
}
