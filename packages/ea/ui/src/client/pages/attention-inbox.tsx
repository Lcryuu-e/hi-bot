/** Cross-project attention inbox behind the sidebar header. */
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Attention, Project } from '@ea/shared'
import { attentionApi, projectsApi } from '../api.ts'
import { useApiData, useDsh, useMutate } from '../data.ts'
import { useToast } from '../toast.ts'
import { Badge, EmptyState, Field, LoadingBlock, Page, PageHeader, TextArea, TimeAgo } from '../components.ts'
import { AlertIcon } from '../icons.ts'

// Stable identity: a fresh Map on every getSnapshot would loop React.
const EMPTY_SESSION_STATUS = new Map<string, any>()
const EMPTY_QUESTION_SNAPSHOT = { active: [] as Array<{ callId: string; questions: Array<{ id: string; question: string; header?: string; options?: Array<{ label: string; description?: string }> }> }> }
const EMPTY_SESSION_LIST = { byId: {} as Record<string, unknown> }

const KIND_LABEL: Record<Attention['kind'], string> = {
  decision: '待决策', blocked: '阻塞', acceptance: '待验收', risk: '风险', stalled: '停滞', budget: '预算',
}

/** Answerable card for a durable question record (works after Host restart). */
function DurableQuestionCard({ item }: { item: Attention }): ReactNode {
  const toast = useToast()
  const ctxRef = useDsh() as {
    uiWorkspace?: { openSession?: (id: string) => unknown }
    userQuestionPanels?: { reveal?: (sessionId: string, callId: string) => boolean }
    get?: (name: string) => unknown
  } | undefined
  const { pending, run } = useMutate()
  const [selected, setSelected] = useState<string[]>([])
  const [custom, setCustom] = useState('')
  const options = item.options ?? []
  const toggle = (label: string): void => {
    setSelected(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])
  }
  const ready = selected.length > 0 || custom.trim() !== ''
  // A question still waiting inside the Session can only be resolved by its own
  // card; submitting here would queue behind the blocked turn and deadlock.
  const live = item.callId !== undefined
    && (item.status === 'open' || item.deliveryStatus === 'failed')
  // Open the owning Session and put its native question panel back in the
  // composer, so the user answers through the one channel that can settle the
  // waiting tool call.
  const openInSession = (): void => {
    const sessionId = item.sessionId
    const callId = item.callId
    if (sessionId === undefined || callId === undefined) return
    const uiWorkspace = (ctxRef?.uiWorkspace
      ?? (ctxRef?.get?.('uiWorkspace') as { openSession?: (id: string) => unknown } | undefined)) as
      | { openSession?: (id: string) => unknown }
      | undefined
    uiWorkspace?.openSession?.(sessionId)
    window.setTimeout(() => {
      const panels = (ctxRef?.userQuestionPanels
        ?? (ctxRef?.get?.('userQuestionPanels') as { reveal?: (sessionId: string, callId: string) => boolean } | undefined)) as
        | { reveal?: (sessionId: string, callId: string) => boolean }
        | undefined
      panels?.reveal?.(sessionId, callId)
    }, 350)
  }
  const submit = (): void => {
    if (!ready) return
    const text = [...selected, custom.trim()].filter(Boolean).join('；')
    void run(`attention-${item.id}`, () => attentionApi.answer(item.id, { answer: text }), {
      onSuccess: (updated) => {
        setSelected([])
        setCustom('')
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '已记录，但 Worker 未收到')
        else toast.push('ok', '已回复，Worker 会继续执行')
      },
      onError: message => toast.push('err', message),
    })
  }
  return (
    <section className="ea-attention-card ea-pending-question" role="group">
      <div className="ea-attention-card-head"><Badge tone="warn">待回答</Badge><span className="ea-attention-time">已持久保存</span></div>
      <p className="ea-attention-context" style={{ whiteSpace: 'pre-wrap' }}>{item.question}</p>
      {live ? <p className="ea-attention-context">该问题仍在会话内等待回答，请到对应会话的提问卡中提交；这里提交会与运行中的会话互相等待。</p> : null}
      {options.length > 0 ? (
        <div className="ea-project-question-options">
          {options.map(option => (
            <button type="button" key={option.id} className={selected.includes(option.label) ? 'ea-btn ea-btn-primary' : 'ea-btn'} onClick={() => toggle(option.label)}>{option.label}</button>
          ))}
        </div>
      ) : null}
      <Field label="补充回答"><TextArea value={custom} onChange={setCustom} rows={2} placeholder="也可以直接输入回答" /></Field>
      <div className="ea-control-actions">
        {live
          ? <button type="button" className="ea-btn ea-btn-primary" onClick={openInSession}>去会话中回答</button>
          : <button type="button" className="ea-btn ea-btn-primary" disabled={pending === `attention-${item.id}` || !ready} onClick={submit}>{pending === `attention-${item.id}` ? '提交中…' : '提交回答'}</button>}
      </div>
    </section>
  )
}

/** Native pending question, mirrored into the Todo tab for the current Session. */
function PendingQuestionCard({ sessionId }: { sessionId: string }): ReactNode {
  const ctx = useDsh()
  type Question = { id: string; question: string; header?: string; options?: Array<{ label: string; description?: string }> }
  type Pending = { sessionId: string; callId?: string; key?: string; questions: Question[]; answer?: (answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> }) => Promise<void> }
  const sessions = ((ctx as { get?: (name: string) => unknown } | undefined)?.get?.('sessions') ?? ctx?.sessions) as {
    binding?: (id: string) => { session?: { projections?: { faceOf?: (name: string) => { subscribe: (listener: () => void) => () => void; getSnapshot: () => unknown } } } }
    list?: { subscribe: (listener: () => void) => () => void; getSnapshot: () => unknown }
  } | undefined
  const uiSession = ((ctx as { get?: (name: string) => unknown } | undefined)?.get?.('uiSession') ?? ctx?.uiSession) as {
    sessionStatus: {
      subscribe: (listener: () => void) => () => void
      getSnapshot: () => Map<string, { pendingInteraction?: { kind: string; questions: Question[]; answer: (answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> }) => Promise<void> } }>
    }
  } | undefined
  const status = useSyncExternalStore(
    listener => (uiSession === undefined ? () => {} : uiSession.sessionStatus.subscribe(listener)),
    () => (uiSession === undefined ? EMPTY_SESSION_STATUS : uiSession.sessionStatus.getSnapshot()),
    () => EMPTY_SESSION_STATUS,
  )
  const listSnapshot = useSyncExternalStore(
    listener => (sessions?.list === undefined ? () => {} : sessions.list.subscribe(listener)),
    () => (sessions?.list === undefined ? EMPTY_SESSION_LIST : sessions.list.getSnapshot()),
    () => EMPTY_SESSION_LIST,
  ) as { byId?: Record<string, unknown>; items?: Array<{ id?: string; sessionId?: string }> }
  const listIds = Object.keys(listSnapshot.byId ?? {})
  const projectionPending = (() => {
    const ids = listIds.length > 0 ? listIds : (listSnapshot.items ?? []).map(item => item.id ?? item.sessionId).filter((id): id is string => id !== undefined)
    for (const id of ids) {
      const face = sessions?.binding?.(id)?.session?.projections?.faceOf?.('userQuestions')
      if (face === undefined) continue
      const snapshot = face.getSnapshot() as { active?: Array<{ callId: string; questions: Question[] }> }
      const row = (snapshot.active ?? []).find(item => item.questions.length > 0)
      if (row !== undefined) return { sessionId: id, callId: row.callId, questions: row.questions } satisfies Pending
    }
    return undefined
  })()
  const statusPending = (() => {
    const current = status.get(sessionId)?.pendingInteraction
    if (current?.kind === 'question' && current.questions.length > 0) return { sessionId, ...(current.callId === undefined ? {} : { callId: current.callId }), ...(current.key === undefined ? {} : { key: current.key }), questions: current.questions, answer: current.answer } satisfies Pending
    for (const [id, value] of status.entries()) {
      const interaction = value.pendingInteraction
      if (interaction?.kind === 'question' && interaction.questions.length > 0) return { sessionId: id, ...(interaction.callId === undefined ? {} : { callId: interaction.callId }), ...(interaction.key === undefined ? {} : { key: interaction.key }), questions: interaction.questions, answer: interaction.answer } satisfies Pending
    }
    return undefined
  })()
  const pending = (statusPending ?? projectionPending) as Pending | undefined
  const [answers, setAnswers] = useState<Record<string, { selected: string; custom: string }>>({})
  const [busy, setBusy] = useState(false)
  if (pending === undefined) return null
  const questions: Question[] = pending.questions
  const valueOf = (id: string): { selected: string; custom: string } => answers[id] ?? { selected: '', custom: '' }
  const ready = questions.every(question => {
    const value = valueOf(question.id)
    return value.selected !== '' || value.custom.trim() !== ''
  })
  const update = (id: string, patch: Partial<{ selected: string; custom: string }>): void => {
    setAnswers(current => ({ ...current, [id]: { ...(current[id] ?? { selected: '', custom: '' }), ...patch } }))
  }
  const submit = (): void => {
    if (busy || !ready) return
    setBusy(true)
    try {
      const remote = ((ctx as { get?: (name: string) => unknown } | undefined)?.get?.('remote') ?? ctx?.remote) as { userQuestions?: { answer?: (sessionId: string, callId: string, answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> }) => Promise<unknown> } } | undefined
      const submitAnswers = {
        answers: questions.map(question => {
          const value = valueOf(question.id)
          return {
            id: question.id,
            selected: value.selected === '' ? [] : [value.selected],
            ...(value.custom.trim() === '' ? {} : { custom: value.custom.trim() }),
          }
        }),
      }
      const callId = pending.callId ?? pending.key?.split(':').at(-1) ?? ''
      const hasRemote = remote?.userQuestions?.answer !== undefined
      // The foreground card owns the live waterfall; answering it settles the
      // Host request directly. The Remote path only applies to a continued card.
      const request = pending.answer !== undefined
        ? pending.answer(submitAnswers)
        : hasRemote && callId !== ''
          ? remote!.userQuestions!.answer!(pending.sessionId, callId, submitAnswers)
          : Promise.reject(new Error('no answer channel'))
      void request.catch(() => {}).finally(() => { setBusy(false); setAnswers({}) })
    } catch {
      setBusy(false)
    }
  }
  return (
    <section className="ea-attention-card ea-pending-question">
      <div className="ea-attention-card-head"><Badge tone="warn">待回答</Badge><span className="ea-attention-time">{questions.length > 1 ? `共 ${questions.length} 题` : '当前会话'}</span></div>
      {questions.map((question, index) => {
        const value = valueOf(question.id)
        return (
          <div className="ea-pending-question-item" key={question.id}>
            <h3 className="ea-attention-question">{question.header ?? (`问题 ${index + 1}`)}</h3>
            <p className="ea-attention-context">{question.question}</p>
            {(question.options ?? []).length > 0 ? <div className="ea-project-question-options">{(question.options ?? []).map((option: { label: string; description?: string }) => <button type="button" key={option.label} className={value.selected === option.label ? 'ea-btn ea-btn-primary' : 'ea-btn'} onClick={() => update(question.id, { selected: option.label })}>{option.label}</button>)}</div> : null}
            <Field label={questions.length > 1 ? `第 ${index + 1} 题补充` : '补充回答'}><TextArea value={value.custom} onChange={custom => update(question.id, { custom })} rows={2} placeholder="也可以直接输入回答" /></Field>
          </div>
        )
      })}
      <div className="ea-control-actions"><button type="button" className="ea-btn ea-btn-primary" disabled={busy || !ready} onClick={submit}>{busy ? '提交中…' : questions.length > 1 ? '提交全部回答' : '提交回答'}</button></div>
    </section>
  )
}

/** Open Attention items across projects, with inline answers. */
export function AttentionInboxPanel({ sessionId }: { sessionId?: string } = {}): ReactNode {
  const toast = useToast()
  const { pending, run } = useMutate()
  const attention = useApiData<Attention[]>('ea:attention:open', () => attentionApi.list(), { cacheMs: 3_000, pollMs: 15_000 })
  const projects = useApiData<Project[]>('ea:attention:projects', projectsApi.list, { cacheMs: 20_000 })
  const [answer, setAnswer] = useState<Record<string, string>>({})
  const names = useMemo(() => new Map((projects.data ?? []).map(project => [project.id, project.name])), [projects.data])

  const submit = (item: Attention) => {
    const text = answer[item.id]?.trim() ?? ''
    if (!text) return
    void run(`attention-${item.id}`, () => attentionApi.answer(item.id, { answer: text }), {
      onSuccess: (updated) => {
        setAnswer(current => ({ ...current, [item.id]: '' }))
        attention.refresh()
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '已记录决定，但主 Bot 未收到')
        else toast.push('ok', '已回复，主 Bot 会继续处理')
      },
      onError: message => toast.push('err', message),
    })
  }

  const items = (attention.data ?? []).filter(item => item.kind !== 'decision' && item.status === 'open')
  const ttlMs = 30 * 60_000
  const questionRecords = (attention.data ?? []).filter(item => {
    if (item.kind !== 'decision') return false
    if (item.status === 'open' || (item.status === 'answered' && item.deliveryStatus === 'failed')) {
      // A question belongs to the turn that asked it; a stale one has nowhere
      // to deliver an answer, so it is hidden rather than offered.
      return Date.now() - Date.parse(item.createdAt) <= ttlMs
    }
    return false
  })
  return (
    <Page className="ea-page-scroll">
      <PageHeader title="待你决定" subtitle="跨项目的阻塞、验收异常、风险和停滞事项；普通进度不会出现在这里。" />
      {questionRecords.map(item => <DurableQuestionCard key={item.id} item={item} />)}
      {sessionId === undefined ? null : <PendingQuestionCard sessionId={sessionId} />}
      {attention.loading && items.length === 0 ? <LoadingBlock label="加载待你决定的事项…" /> : items.length === 0 ? (
        <EmptyState icon={<AlertIcon size={26} />} title="没有需要你决定的事项" description="Worker 会继续执行；需要拍板时才会出现在这里。" />
      ) : (
        <div className="ea-attention-list">
          {items.map(item => (
            <section className="ea-attention-card" key={item.id}>
              <div className="ea-attention-card-head">
                <Badge tone={item.kind === 'blocked' || item.kind === 'stalled' || item.kind === 'budget' ? 'warn' : 'purple'}>{KIND_LABEL[item.kind]}</Badge>
                <span className="ea-attention-time">{names.get(item.projectId ?? '') ?? item.projectId ?? '个人页'} · <TimeAgo iso={item.createdAt} /></span>
              </div>
              <h3 className="ea-attention-question">{item.question}</h3>
              {item.context ? <p className="ea-attention-context">{item.context}</p> : null}
              {item.evidence.length > 0 ? <div className="ea-attention-evidence">{item.evidence.map((line, index) => <code className="ea-code" key={index}>{line}</code>)}</div> : null}
              <Field label="回复">
                <TextArea value={answer[item.id] ?? ''} onChange={value => setAnswer(current => ({ ...current, [item.id]: value }))} rows={2} placeholder="写清你的决定；回复后会送到主 Bot。" />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" disabled={pending === `attention-${item.id}` || !(answer[item.id]?.trim())} onClick={() => submit(item)}>提交回复</button>
                <button className="ea-btn" disabled={pending === `attention-${item.id}`} onClick={() => {
                  void run(`attention-${item.id}`, () => attentionApi.cancel(item.id), {
                    onSuccess: () => { attention.refresh(); toast.push('ok', '已忽略该事项') },
                    onError: message => toast.push('err', message),
                  })
                }}>忽略</button>
              </div>
            </section>
          ))}
        </div>
      )}
    </Page>
  )
}
