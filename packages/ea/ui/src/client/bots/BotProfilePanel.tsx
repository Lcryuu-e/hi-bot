/**
 * Bot profile panel: the 「详情 / 资料库」 two-tab body the right Sidebar shows
 * while a Bot conversation is on screen.
 *
 * The panel reads the Bot from the Host, toggles routines, and edits or creates
 * library files through the Bot PATCH route.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Bot, BotLibraryFile, BotRoutine, BotSkill } from '@ea/shared'
import { botsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { CloseIcon, EditIcon } from '../icons.tsx'
import { invalidate, useApiData } from '../data.ts'
import { BotEditDialog } from './BotEditDialog.tsx'
import { BotLibraryFileDialog, LIBRARY_GROUP_LABELS, type LibraryGroup } from './BotLibraryFileDialog.tsx'
import { BotSkillDialog } from './BotSkillDialog.tsx'
import { BotSkillImportDialog } from './BotSkillImportDialog.tsx'

/** Props supplied by the right Sidebar tab body registration. */
export interface BotProfilePanelProps {
  readonly botId: string
  /** Close the dedicated Bot sidebar and return to the native tabs. */
  readonly onClose?: () => void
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
function RoutineRow({ routine, onToggle, onDelete, pending }: {
  routine: BotRoutine
  onToggle: (next: boolean) => void
  onDelete: () => void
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
      <button type="button" className="ea-bot-link" onClick={onDelete} disabled={pending}>删除</button>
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
export function BotProfilePanel({ botId, onClose }: BotProfilePanelProps): ReactNode {
  const [tab, setTab] = useState<'detail' | 'library' | 'skills'>('detail')
  const [editOpen, setEditOpen] = useState(false)
  const [pendingRoutine, setPendingRoutine] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [routineForm, setRoutineForm] = useState<{ title: string; type: 'cron' | 'event'; cron: string; event: string; prompt: string; deliveryChannel: string; confirmMinutes: string; captureArtifacts: boolean } | undefined>(undefined)
  const [routineSaving, setRoutineSaving] = useState(false)
  const [fileEditor, setFileEditor] = useState<{ file?: BotLibraryFile; group: LibraryGroup } | undefined>(undefined)
  const [fileSaving, setFileSaving] = useState(false)
  const [fileError, setFileError] = useState<string | undefined>(undefined)
  const [skillEditor, setSkillEditor] = useState<BotSkill | null | undefined>(undefined)
  const [skillSaving, setSkillSaving] = useState(false)
  const [skillError, setSkillError] = useState<string | undefined>(undefined)
  const [skillImportOpen, setSkillImportOpen] = useState(false)
  const botRes = useApiData<Bot>(`ea:bot:${botId}`, () => botsApi.get(botId), { cacheMs: 4_000, pollMs: 10_000 })
  const memoryRes = useApiData(`ea:bot-memory:${botId}`, () => botsApi.memory(botId), { cacheMs: 6_000, pollMs: 20_000 })
  const memory = memoryRes.data
  const bot = botRes.data

  useEffect(() => {
    setFileEditor(undefined)
    setFileError(undefined)
    setFileSaving(false)
    setSkillEditor(undefined)
    setSkillError(undefined)
    setSkillSaving(false)
    setSkillImportOpen(false)
    setRoutineForm(undefined)
  }, [botId])

  const grouped = useMemo(() => {
    const groups: Record<LibraryGroup, Bot['library']> = { role: [], work: [], constraint: [] }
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

  const openFileEditor = (file: BotLibraryFile | undefined, group: LibraryGroup): void => {
    setFileError(undefined)
    setFileEditor({ file, group })
  }

  const saveFile = (nextFile: BotLibraryFile): void => {
    if (bot === undefined || fileEditor === undefined) return
    setFileSaving(true)
    setFileError(undefined)
    const library = fileEditor.file === undefined
      ? [...bot.library, nextFile]
      : bot.library.map(file => (file.id === nextFile.id ? nextFile : file))
    void botsApi.patch(bot.id, { library }).then((updated) => {
      invalidate(`ea:bot:${bot.id}`)
      invalidate('ea:bots')
      botRes.setData(updated)
      setFileEditor(undefined)
    }).catch((cause: unknown) => {
      setFileError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { setFileSaving(false) })
  }

  const saveSkill = (nextSkill: BotSkill): void => {
    if (bot === undefined || skillEditor === undefined) return
    setSkillSaving(true)
    setSkillError(undefined)
    const skills = skillEditor === null
      ? [...(bot.skills ?? []), nextSkill]
      : (bot.skills ?? []).map(skill => (skill.id === nextSkill.id ? nextSkill : skill))
    void botsApi.patch(bot.id, { skills }).then((updated) => {
      invalidate(`ea:bot:${bot.id}`)
      invalidate('ea:bots')
      botRes.setData(updated)
      setSkillEditor(undefined)
    }).catch((cause: unknown) => {
      setSkillError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { setSkillSaving(false) })
  }

  const deleteSkill = (skill: BotSkill): void => {
    if (bot === undefined) return
    setSkillError(undefined)
    void botsApi.patch(bot.id, { skills: (bot.skills ?? []).filter(item => item.id !== skill.id) }).then((updated) => {
      invalidate(`ea:bot:${bot.id}`)
      invalidate('ea:bots')
      botRes.setData(updated)
    }).catch((cause: unknown) => {
      setSkillError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  const createRoutine = (): void => {
    if (bot === undefined || routineForm === undefined) return
    setRoutineSaving(true)
    setError(undefined)
    void botsApi.createRoutine(bot.id, {
      title: routineForm.title,
      type: routineForm.type,
      ...(routineForm.type === 'cron' ? { cron: routineForm.cron } : { event: routineForm.event }),
      ...(routineForm.prompt === '' ? {} : { prompt: routineForm.prompt }),
      ...(routineForm.deliveryChannel === '' ? {} : { deliveryChannel: routineForm.deliveryChannel }),
      ...(routineForm.confirmMinutes === '' ? {} : { confirmBeforeMinutes: Number(routineForm.confirmMinutes) }),
      captureArtifacts: routineForm.captureArtifacts,
    }).then(() => {
      setRoutineForm(undefined)
      botRes.refresh()
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setRoutineSaving(false))
  }

  const deleteRoutine = (routine: BotRoutine): void => {
    if (bot === undefined) return
    setPendingRoutine(routine.id)
    void botsApi.deleteRoutine(bot.id, routine.id).then(() => botRes.refresh()).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setPendingRoutine(undefined))
  }

  if (bot === undefined) {
    return <div className="ea-bot-panel ea-bot-panel-empty">{botRes.loading ? '加载中…' : '未找到该机器人'}</div>
  }

  return (
    <div className="ea-bot-panel" data-bot-id={bot.id}>
      {onClose === undefined ? null : (
        <button type="button" className="ea-bot-close" aria-label="关闭 Bot 详情" title="关闭" onClick={onClose}>
          <CloseIcon size={14} />
        </button>
      )}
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
      <BotLibraryFileDialog
        open={fileEditor !== undefined}
        file={fileEditor?.file}
        defaultGroup={fileEditor?.group ?? 'role'}
        saving={fileSaving}
        error={fileError}
        onClose={() => { setFileEditor(undefined); setFileError(undefined) }}
        onSave={saveFile}
      />
      <BotSkillImportDialog
        open={skillImportOpen}
        botId={bot.id}
        onClose={() => setSkillImportOpen(false)}
        onImported={(updated) => {
          invalidate(`ea:bot:${bot.id}`)
          invalidate('ea:bots')
          botRes.setData(updated)
        }}
      />
      <BotSkillDialog
        open={skillEditor !== undefined}
        skill={skillEditor ?? undefined}
        saving={skillSaving}
        error={skillError}
        onClose={() => { setSkillEditor(undefined); setSkillError(undefined) }}
        onSave={saveSkill}
      />

      <div className="ea-bot-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'detail'} className={`ea-bot-tab${tab === 'detail' ? ' ea-bot-tab-active' : ''}`} onClick={() => setTab('detail')}>详情</button>
        <button type="button" role="tab" aria-selected={tab === 'skills'} className={`ea-bot-tab${tab === 'skills' ? ' ea-bot-tab-active' : ''}`} onClick={() => setTab('skills')}>技能</button>
        <button type="button" role="tab" aria-selected={tab === 'library'} className={`ea-bot-tab${tab === 'library' ? ' ea-bot-tab-active' : ''}`} onClick={() => setTab('library')}>资料库</button>
      </div>

      {error !== undefined ? <div className="ea-bot-error">{error}</div> : null}



      {tab === 'detail' ? (
        <div className="ea-bot-detail">
          {bot.profile !== '' ? <p className="ea-bot-profile">{bot.profile}</p> : null}
          <div className="ea-bot-section-head">
            <span>例行任务</span>
            <button type="button" className="ea-bot-link" onClick={() => setRoutineForm({ title: '', type: 'cron', cron: '0 8 * * *', event: '', prompt: '', deliveryChannel: '', confirmMinutes: '', captureArtifacts: false })}>新建</button>
          </div>
          {routineForm === undefined ? null : (
            <div className="ea-bot-routine-form">
              <input className="ea-input" value={routineForm.title} onChange={event => setRoutineForm({ ...routineForm, title: event.target.value })} placeholder="任务标题" />
              <select className="ea-select" value={routineForm.type} onChange={event => setRoutineForm({ ...routineForm, type: event.target.value as 'cron' | 'event' })}>
                <option value="cron">定时</option>
                <option value="event">事件</option>
              </select>
              {routineForm.type === 'cron' ? (
                <input className="ea-input" value={routineForm.cron} onChange={event => setRoutineForm({ ...routineForm, cron: event.target.value })} placeholder="cron，例如 0 8 * * *" />
              ) : (
                <input className="ea-input" value={routineForm.event} onChange={event => setRoutineForm({ ...routineForm, event: event.target.value })} placeholder="事件名，例如 report.submitted" />
              )}
              <input className="ea-input" value={routineForm.prompt} onChange={event => setRoutineForm({ ...routineForm, prompt: event.target.value })} placeholder="触发指令，可留空" />
              <select className="ea-select" value={routineForm.deliveryChannel} onChange={event => setRoutineForm({ ...routineForm, deliveryChannel: event.target.value })}>
                <option value="">不投递 IM</option>
                <option value="feishu">飞书</option>
                <option value="dingtalk">钉钉</option>
                <option value="wecom">企业微信</option>
                <option value="weixin">微信</option>
              </select>
              <input className="ea-input" type="number" min="1" value={routineForm.confirmMinutes} onChange={event => setRoutineForm({ ...routineForm, confirmMinutes: event.target.value })} placeholder="提前确认分钟" />
              <label className="ea-bot-check"><input type="checkbox" checked={routineForm.captureArtifacts} onChange={event => setRoutineForm({ ...routineForm, captureArtifacts: event.target.checked })} /> 交付产物</label>
              <button type="button" className="ea-btn ea-btn-primary ea-btn-sm" onClick={createRoutine} disabled={routineSaving || routineForm.title.trim() === ''}>创建</button>
              <button type="button" className="ea-btn ea-btn-sm" onClick={() => setRoutineForm(undefined)} disabled={routineSaving}>取消</button>
            </div>
          )}
          <div className="ea-bot-routines">
            {bot.routines.length === 0 ? <div className="ea-bot-muted">暂无例行任务</div> : null}
            {bot.routines.map(routine => (
              <RoutineRow
                key={routine.id}
                routine={routine}
                pending={pendingRoutine === routine.id}
                onToggle={(next) => { void toggleRoutine(routine, next) }}
                onDelete={() => deleteRoutine(routine)}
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
      ) : tab === 'library' ? (
        <div className="ea-bot-library">
          <div className="ea-bot-search">
            <input type="search" placeholder="搜索资料…" aria-label="搜索资料" />
            <button type="button" className="ea-bot-search-add" aria-label="新增资料" onClick={() => openFileEditor(undefined, 'role')}>＋</button>
          </div>
          {(['role', 'work', 'constraint'] as const).map(group => (
            <div className="ea-bot-library-group" key={group}>
              <div className="ea-bot-section-head"><span>{LIBRARY_GROUP_LABELS[group]}</span><span className="ea-bot-muted">{grouped[group].length} 份</span></div>
              {grouped[group].map(file => (
                <div className="ea-bot-file" key={file.id} data-library-file-id={file.id}>
                  <span className="ea-bot-file-icon" aria-hidden="true">▤</span>
                  <span className="ea-bot-file-body">
                    <span className="ea-bot-file-title">{file.title}</span>
                    <span className="ea-bot-file-meta">更新 {formatUpdated(file.updatedAt)} · {file.source}</span>
                  </span>
                  <button
                    type="button"
                    className="ea-bot-file-edit"
                    aria-label={`编辑 ${file.title}`}
                    title="编辑"
                    onClick={() => openFileEditor(file, file.group)}
                  >
                    <EditIcon size={14} />
                  </button>
                </div>
              ))}
              {grouped[group].length === 0 ? <div className="ea-bot-muted">暂无</div> : null}
            </div>
          ))}
          <p className="ea-bot-footnote">资料库文档可编辑，保存后对新会话生效。</p>
        </div>
      ) : tab === 'skills' ? (
        <div className="ea-bot-skills">
          <div className="ea-bot-section-head">
            <span>技能包</span>
            <span className="ea-bot-skill-actions">
              <button type="button" className="ea-bot-link" onClick={() => setSkillImportOpen(true)}>导入技能</button>
              <button type="button" className="ea-bot-link" onClick={() => { setSkillError(undefined); setSkillEditor(null) }}>添加技能</button>
            </span>
          </div>
          <p className="ea-bot-footnote">技能只注入当前 Bot 的会话身份层；其他 Bot 不可见。保存后对新会话生效。</p>
          {skillError === undefined ? null : <p className="ea-bot-error">{skillError}</p>}
          {(bot.skills ?? []).length === 0 ? <div className="ea-bot-muted">还没有技能，点击「添加技能」。</div> : null}
          {(bot.skills ?? []).map(skill => (
            <div className="ea-bot-skill" key={skill.id}>
              <span className="ea-bot-skill-icon" aria-hidden="true">✦</span>
              <span className="ea-bot-file-body">
                <span className="ea-bot-file-title">{skill.name}</span>
                <span className="ea-bot-file-meta">{skill.description}</span>
                <span className="ea-bot-skill-flags">
                  {skill.enabled ? '启用' : '停用'} · {skill.modelInvocable ? '模型可加载' : '模型不可加载'}
                  {' · '}{skill.files?.length ?? 0} 个文件
                  {skill.source === undefined ? '' : ` · ${skill.source.kind === 'github' ? `GitHub ${skill.source.repo}` : '本地'}`}
                </span>
              </span>
              <button type="button" className="ea-bot-file-edit" aria-label={`编辑 ${skill.name}`} title="编辑" onClick={() => { setSkillError(undefined); setSkillEditor(skill) }}><EditIcon size={14} /></button>
              <button type="button" className="ea-bot-link" onClick={() => deleteSkill(skill)}>删除</button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
