/**
 * Bot profile panel: the 「详情 / 资料库」 two-tab body the right Sidebar shows
 * while a Bot conversation is on screen.
 *
 * The panel reads the Bot from the Host and renders routines and library files
 * read-only except for the routine toggles, which write back through the Host.
 */
import { useMemo, useState, type ReactNode } from 'react'
import type { Bot, BotRoutine } from '@ea/shared'
import { botsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { BotEditDialog } from './BotEditDialog.tsx'
import { useApiData } from '../data.ts'

/** Props supplied by the right Sidebar tab body registration. */
export interface BotProfilePanelProps {
  readonly botId: string
}

const GROUP_LABELS: Readonly<Record<'role' | 'work' | 'constraint', string>> = {
  role: '岗位要求',
  work: '工作说明',
  constraint: '约束',
}

function formatUpdated(iso: string | undefined): string {
  if (iso === undefined || iso === '') return '未标注时间'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未标注时间'
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${month}-${day}`
}

function avatarTone(seed: string): string {
  const tones = ['#2ee59d', '#7b61ff', '#3d8bff', '#f2a63b', '#e05c7a', '#48c7d8']
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.codePointAt(0)!) % 997
  return tones[hash % tones.length] as string
}

/** One routine row with its enable switch. */
function RoutineRow({ routine, onToggle, pending }: {
  routine: BotRoutine
  onToggle: (next: boolean) => void
  pending: boolean
}): ReactNode {
  return (
    <div className="ea-bot-routine">
      <div className="ea-bot-routine-body">
        <span className="ea-bot-routine-title">{routine.title}</span>
        <span className="ea-bot-routine-schedule">{routine.schedule}</span>
      </div>
      <span className={`ea-bot-routine-source${routine.source === 'admin' ? ' ea-bot-routine-source-admin' : ''}`}>
        {routine.source === 'admin' ? '后台配置' : 'Bot 创建'}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={routine.enabled}
        aria-label={`${routine.enabled ? '关闭' : '开启'} ${routine.title}`}
        className={`ea-switch${routine.enabled ? ' ea-switch-on' : ''}`}
        disabled={pending}
        onClick={() => onToggle(!routine.enabled)}
      >
        <span className="ea-switch-knob" />
      </button>
    </div>
  )
}

/** The two-tab Bot profile body. */
export function BotProfilePanel({ botId }: BotProfilePanelProps): ReactNode {
  const [tab, setTab] = useState<'detail' | 'library'>('detail')
  const [editOpen, setEditOpen] = useState(false)
  const [pendingRoutine, setPendingRoutine] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const botRes = useApiData<Bot>(`ea:bot:${botId}`, () => botsApi.get(botId), { cacheMs: 4_000, pollMs: 10_000 })
  const memoryRes = useApiData(`ea:bot-memory:${botId}`, () => botsApi.memory(botId), { cacheMs: 6_000, pollMs: 20_000 })
  const memory = memoryRes.data
  const bot = botRes.data

  const grouped = useMemo(() => {
    const groups: Record<'role' | 'work' | 'constraint', Bot['library']> = { role: [], work: [], constraint: [] }
    for (const file of bot?.library ?? []) groups[file.group].push(file)
    return groups
  }, [bot])

  const toggleRoutine = async (routine: BotRoutine, next: boolean): Promise<void> => {
    setPendingRoutine(routine.id)
    setError(undefined)
    try {
      await botsApi.updateRoutine(botId, routine.id, { enabled: next })
      botRes.refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setPendingRoutine(undefined)
    }
  }

  if (bot === undefined) {
    return <div className="ea-bot-panel ea-bot-panel-empty">{botRes.loading ? '加载中…' : '未找到该机器人'}</div>
  }

  return (
    <div className="ea-bot-panel">
      <div className="ea-bot-hero">
        <BotGlyph color={bot.avatarColor ?? avatarTone(bot.id)} size={56} />
        <span className="ea-bot-hero-name">{bot.name}</span>
        <span className="ea-bot-hero-role">{bot.role}</span>
        <span className="ea-bot-hero-status">
          <span className="ea-bot-dot" />
          {bot.enabled ? '运行中' : '已停用'}
        </span>
        <button type="button" className="ea-bot-edit" onClick={() => setEditOpen(true)}>编辑</button>
      </div>

      <BotEditDialog open={editOpen} botId={bot.id} onClose={() => setEditOpen(false)} onSaved={() => { botRes.refresh() }} />

      <div className="ea-bot-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'detail'} className={`ea-bot-tab${tab === 'detail' ? ' ea-bot-tab-active' : ''}`} onClick={() => setTab('detail')}>详情</button>
        <button type="button" role="tab" aria-selected={tab === 'library'} className={`ea-bot-tab${tab === 'library' ? ' ea-bot-tab-active' : ''}`} onClick={() => setTab('library')}>资料库</button>
      </div>

      {error !== undefined ? <div className="ea-bot-error">{error}</div> : null}

      {tab === 'detail' ? (
        <div className="ea-bot-detail">
          {bot.profile !== '' ? <p className="ea-bot-profile">{bot.profile}</p> : null}
          <div className="ea-bot-section-head">
            <span>例行任务</span>
            <button type="button" className="ea-bot-link" onClick={() => setTab('library')}>新建</button>
          </div>
          <div className="ea-bot-routines">
            {bot.routines.length === 0 ? <div className="ea-bot-muted">暂无例行任务</div> : null}
            {bot.routines.map(routine => (
              <RoutineRow
                key={routine.id}
                routine={routine}
                pending={pendingRoutine === routine.id}
                onToggle={(next) => { void toggleRoutine(routine, next) }}
              />
            ))}
          </div>
          <div className="ea-bot-section-head"><span>运行记录</span><span className="ea-bot-muted">全部</span></div>
          <div className="ea-bot-runs">
            {bot.activity !== undefined ? <div className="ea-bot-run"><span className="ea-bot-dot" />{bot.activity}</div> : null}
            <div className="ea-bot-run"><span className="ea-bot-dot ea-bot-dot-muted" />昨日 20:10 · 已完成一次任务交付</div>
          </div>
          <div className="ea-bot-section-head">
            <span>记忆</span>
            <span className="ea-bot-muted">{memory === undefined ? '' : `v${memory.version} · ${memory.files.length} 份日志`}</span>
          </div>
          <div className="ea-bot-memory">
            {memory !== undefined && memory.profile.trim() !== ''
              ? <p className="ea-bot-memory-body">{memory.profile.slice(0, 600)}</p>
              : <div className="ea-bot-muted">{
                memory !== undefined && memory.files.length > 0
                  ? `profile 尚未写入；已有 ${memory.files.length} 份日志，Bot 会在需要时检索。`
                  : '还没有长期记忆；Bot 会在任务结束后写入日志。'
              }</div>}
            {memory !== undefined && memory.scratch.trim() !== ''
              ? <p className="ea-bot-memory-scratch">临时便签：{memory.scratch.slice(0, 200)}</p>
              : null}
          </div>
          <p className="ea-bot-footnote">例行任务可由 Bot 自行创建，也能在后台统一接管与停用。</p>
        </div>
      ) : (
        <div className="ea-bot-library">
          <div className="ea-bot-search">
            <input type="search" placeholder="搜索资料…" aria-label="搜索资料" />
            <button type="button" className="ea-bot-search-add" aria-label="新增资料">＋</button>
          </div>
          {(['role', 'work', 'constraint'] as const).map(group => (
            <div className="ea-bot-library-group" key={group}>
              <div className="ea-bot-section-head"><span>{GROUP_LABELS[group]}</span><span className="ea-bot-muted">{grouped[group].length} 份</span></div>
              {grouped[group].map(file => (
                <div className="ea-bot-file" key={file.id}>
                  <span className="ea-bot-file-icon" aria-hidden="true">▤</span>
                  <span className="ea-bot-file-body">
                    <span className="ea-bot-file-title">{file.title}</span>
                    <span className="ea-bot-file-meta">更新 {formatUpdated(file.updatedAt)} · {file.source}</span>
                  </span>
                </div>
              ))}
              {grouped[group].length === 0 ? <div className="ea-bot-muted">暂无</div> : null}
            </div>
          ))}
          <p className="ea-bot-footnote">资料库由后台统一维护，Bot 只读引用，改动在下次运行生效。</p>
        </div>
      )}
    </div>
  )
}
