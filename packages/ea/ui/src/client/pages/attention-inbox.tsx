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

/** Read-only mirror of a question that can only be answered in its own Session. */
function DurableQuestionCard({ item }: { item: Attention }): ReactNode {
  const ctxRef = useDsh() as {
    uiWorkspace?: { openSession?: (id: string) => unknown }
    uiConversation?: { binding?: (id: string) => { activate?: (view: string) => void } }
    userQuestionPanels?: { reveal?: (sessionId: string, callId: string) => boolean }
    get?: (name: string) => unknown
  } | undefined
  const options = item.options ?? []
  // Only the original tool call can settle this question. The card carries
  // context and routes the user to that Session instead of faking a submission.
  const openInSession = (): void => {
    const sessionId = item.sessionId
    const callId = item.callId
    if (sessionId === undefined) return
    const uiWorkspace = (ctxRef?.uiWorkspace
      ?? (ctxRef?.get?.('uiWorkspace') as { openSession?: (id: string) => unknown } | undefined)) as
      | { openSession?: (id: string) => unknown }
      | undefined
    uiWorkspace?.openSession?.(sessionId)
    // A jump to the Session already on screen changes nothing; force its Chat
    // view so the composer shows the question again.
    const conversation = (ctxRef?.uiConversation
      ?? (ctxRef?.get?.('uiConversation') as { binding?: (id: string) => { activate?: (view: string) => void } } | undefined)) as
      | { binding?: (id: string) => { activate?: (view: string) => void } }
      | undefined
    const panels = (ctxRef?.userQuestionPanels
      ?? (ctxRef?.get?.('userQuestionPanels') as { reveal?: (sessionId: string, callId: string) => boolean } | undefined)) as
      | { reveal?: (sessionId: string, callId: string) => boolean }
      | undefined
    if (callId === undefined) return
    // The Session view mounts asynchronously; retry a few times instead of one
    // fixed delay so a slow first paint still lands on the panel.
    for (const delay of [200, 500, 1000, 1800]) {
      window.setTimeout(() => {
        conversation?.binding?.(sessionId)?.activate?.('chat')
        panels?.reveal?.(sessionId, callId)
      }, delay)
    }
  }
  return (
    <section className="ea-attention-card ea-pending-question" role="group">
      <div className="ea-attention-card-head"><Badge tone="warn">待回答</Badge><span className="ea-attention-time">本轮有效</span></div>
      <p className="ea-attention-context" style={{ whiteSpace: 'pre-wrap' }}>{item.question}</p>
      {options.length > 0 ? (
        <div className="ea-attention-context">{options.map(option => option.label).join(' / ')}</div>
      ) : null}
      <p className="ea-attention-context">该问题在你开启下一轮对话前一直有效。请打开该会话，在原生提问卡里回答；即使 Bot 已先给出回答，你补答后它仍会按这条信息再回复一轮。</p>
      <div className="ea-control-actions">
        <button type="button" className="ea-btn ea-btn-primary" disabled={item.sessionId === undefined} onClick={openInSession}>去会话中回答</button>
      </div>
    </section>
  )
}

/** Live question in Todo: read-only, with one jump back to its Session. */
function PendingQuestionCard({ sessionId }: { sessionId: string }): ReactNode {
  const ctx = useDsh() as {
    uiWorkspace?: { openSession?: (id: string) => unknown }
    uiConversation?: { binding?: (id: string) => { activate?: (view: string) => void } }
    userQuestionPanels?: { reveal?: (sessionId: string, callId: string) => boolean }
    get?: (name: string) => unknown
  } | undefined
  type Question = { id: string; question: string; header?: string; options?: Array<{ label: string; description?: string }> }
  const uiSession = ((ctx?.get?.('uiSession') ?? (ctx as { uiSession?: unknown } | undefined)?.uiSession) as {
    sessionStatus: {
      subscribe: (listener: () => void) => () => void
      getSnapshot: () => Map<string, { pendingInteraction?: { kind: string; callId?: string; questions: Question[] } }>
    }
  } | undefined)
  const status = useSyncExternalStore(
    listener => (uiSession === undefined ? () => {} : uiSession.sessionStatus.subscribe(listener)),
    () => (uiSession === undefined ? EMPTY_SESSION_STATUS : uiSession.sessionStatus.getSnapshot()),
    () => EMPTY_SESSION_STATUS,
  )
  const entry = (() => {
    const current = status.get(sessionId)?.pendingInteraction
    if (current?.kind === 'question' && current.questions.length > 0) return { sessionId, callId: current.callId, questions: current.questions as Question[] }
    for (const [id, value] of status.entries()) {
      const interaction = value.pendingInteraction
      if (interaction?.kind === 'question' && interaction.questions.length > 0) {
        return { sessionId: id, callId: interaction.callId, questions: interaction.questions as Question[] }
      }
    }
    return undefined
  })()
  if (entry === undefined) return null
  const open = (): void => {
    const workspace = (ctx?.uiWorkspace ?? (ctx?.get?.('uiWorkspace') as { openSession?: (id: string) => unknown } | undefined)) as
      | { openSession?: (id: string) => unknown }
      | undefined
    workspace?.openSession?.(entry.sessionId)
    // A same-Session jump changes nothing by itself; force the Chat view so the
    // composer carries the question panel again.
    const conversation = (ctx?.uiConversation
      ?? (ctx?.get?.('uiConversation') as { binding?: (id: string) => { activate?: (view: string) => void } } | undefined)) as
      | { binding?: (id: string) => { activate?: (view: string) => void } }
      | undefined
    window.setTimeout(() => {
      conversation?.binding?.(entry.sessionId)?.activate?.('chat')
      const panels = (ctx?.userQuestionPanels
        ?? (ctx?.get?.('userQuestionPanels') as { reveal?: (sessionId: string, callId: string) => boolean } | undefined)) as
        | { reveal?: (sessionId: string, callId: string) => boolean }
        | undefined
      if (entry.callId !== undefined) panels?.reveal?.(entry.sessionId, entry.callId)
    }, 250)
  }
  return (
    <section className="ea-attention-card ea-pending-question" role="group">
      <div className="ea-attention-card-head"><Badge tone="warn">待回答</Badge><span className="ea-attention-time">本轮有效</span></div>
      <p className="ea-attention-context" style={{ whiteSpace: 'pre-wrap' }}>{entry.questions.map(question => question.question).join('\n')}</p>
      {entry.questions.some(question => (question.options ?? []).length > 0) ? (
        <div className="ea-attention-context">
          {entry.questions.flatMap(question => (question.options ?? []).map(option => option.label)).join(' / ')}
        </div>
      ) : null}
      <p className="ea-attention-context">该问题在你开启下一轮对话前一直有效。请打开该会话，在原生提问卡里回答；即使 Bot 已先给出回答，你补答后它仍会按这条信息再回复一轮。</p>
      <div className="ea-control-actions">
        <button type="button" className="ea-btn ea-btn-primary" onClick={open}>去会话中回答</button>
      </div>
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
  // The Host retires a question at the next user turn; this is only a safety net.
  const ttlMs = 24 * 60 * 60_000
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
