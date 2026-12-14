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

/** Services a question card needs to route its answer back to the Session. */
type QuestionJumpContext = {
  uiWorkspace?: { openSession?: (id: string) => unknown }
  uiConversation?: { binding?: (id: string) => { activate?: (view: string) => void } }
  userQuestionPanels?: { reveal?: (sessionId: string, callId: string) => boolean }
  get?: (name: string) => unknown
}

/** Pick the Chat tab of the Session on screen when it is not already selected. */
function selectChatTab(): void {
  // ui-conversation is intentionally untouched by this fork and exposes no View
  // selection API, so the Chat tab is chosen through its own tab button. Chat is
  // the fixed first tab whenever the tab strip renders.
  const tab = document.querySelector<HTMLElement>('[data-conversation-tabs] [role="tab"]')
  if (tab === null || tab.getAttribute('aria-selected') === 'true') return
  tab.click()
}

/**
 * Put one question back in front of the user: open its Session, show the Chat
 * View, and reveal the native panel that owns the answer.
 * @param ctx - client context carrying the workspace, conversation, and panel services.
 * @param sessionId - Session that asked the question.
 * @param callId - `ask_user_question` call id, when the record still carries it.
 */
function jumpToQuestion(ctx: QuestionJumpContext | undefined, sessionId: string, callId: string | undefined): void {
  // Only ctx.get() is safe here: reading a service the plugin does not inject
  // throws, and userQuestionPanels is not in this plugin's inject list.
  function service<T>(name: string): T | undefined { return ctx?.get?.(name) as T | undefined }
  const workspace = service<QuestionJumpContext['uiWorkspace']>('uiWorkspace')
  const conversation = service<QuestionJumpContext['uiConversation']>('uiConversation')
  const panels = service<QuestionJumpContext['userQuestionPanels']>('userQuestionPanels')
  // A record can outlive its Session; the jump then has nowhere to go.
  try { workspace?.openSession?.(sessionId) } catch (_error: unknown) { return }
  const step = (): void => {
    // activate() assembles the View's data; selecting the tab is what the user sees.
    try { conversation?.binding?.(sessionId)?.activate?.('chat') } catch (_error: unknown) { /* stale binding */ }
    selectChatTab()
    if (callId === undefined) return
    try { panels?.reveal?.(sessionId, callId) } catch (_error: unknown) { /* no panel left to reveal */ }
  }
  // The Session view mounts asynchronously; retry instead of one fixed delay so
  // a slow first paint still lands on the panel.
  for (const delay of [0, 200, 500, 1000, 1800]) window.setTimeout(step, delay)
}

const KIND_LABEL: Record<Attention['kind'], string> = {
  decision: '待决策', blocked: '阻塞', acceptance: '待验收', risk: '风险', stalled: '停滞', budget: '预算',
}

/** Read-only mirror of a question that can only be answered in its own Session. */
function DurableQuestionCard({ item, onRetry, retrying, onAnswer, submitting }: {
  item: Attention
  /** Retry a recorded answer whose delivery failed. */
  onRetry: (item: Attention) => void
  retrying: boolean
  /** Submit an answer for a question whose Session is no longer blocked. */
  onAnswer: (item: Attention, text: string) => void
  submitting: boolean
}): ReactNode {
  const ctxRef = useDsh() as QuestionJumpContext | undefined
  const options = item.options ?? []
  const failed = item.status === 'answered' && item.deliveryStatus === 'failed'
  const [selected, setSelected] = useState<string[]>([])
  const [custom, setCustom] = useState('')
  const toggle = (label: string): void => {
    setSelected(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])
  }
  const ready = selected.length > 0 || custom.trim() !== ''
  // Only the original tool call can settle this question. The card carries
  // context and routes the user to that Session instead of faking a submission.
  const openInSession = (): void => {
    const sessionId = item.sessionId
    if (sessionId === undefined) return
    jumpToQuestion(ctxRef, sessionId, item.callId)
  }
  return (
    <section className="ea-attention-card ea-pending-question" role="group">
      <div className="ea-attention-card-head">
        <Badge tone="warn">{failed ? '投递失败' : '待回答'}</Badge>
        <span className="ea-attention-time">{failed ? '已回答' : '本轮有效'}</span>
      </div>
      <p className="ea-attention-context" style={{ whiteSpace: 'pre-wrap' }}>{item.question}</p>
      {failed ? (
        <>
          <p className="ea-attention-context" style={{ whiteSpace: 'pre-wrap' }}>已记录的答复：{item.answer ?? '（空）'}</p>
          {item.deliveryError === undefined ? null : <p className="ea-attention-context">未送达原因：{item.deliveryError}</p>}
          <div className="ea-control-actions">
            <button type="button" className="ea-btn ea-btn-primary" disabled={retrying} onClick={() => onRetry(item)}>{retrying ? '重试中…' : '重试投递'}</button>
          </div>
        </>
      ) : item.blocking === true ? (
        <>
          {options.length > 0 ? (
            <div className="ea-attention-context">{options.map(option => option.label).join(' / ')}</div>
          ) : null}
          <p className="ea-attention-context">该问题正在会话里等待，只能在那个会话的提问卡上回答；在这里提交会与会话互相等待。</p>
          <div className="ea-control-actions">
            <button type="button" className="ea-btn ea-btn-primary" disabled={item.sessionId === undefined} onClick={openInSession}>去会话中回答</button>
          </div>
        </>
      ) : (
        <>
          {options.length > 0 ? (
            <div className="ea-project-question-options">
              {options.map(option => (
                <button
                  key={option.id}
                  type="button"
                  className={selected.includes(option.label) ? 'ea-btn ea-btn-primary' : 'ea-btn'}
                  onClick={() => toggle(option.label)}
                >{option.label}</button>
              ))}
            </div>
          ) : null}
          <Field label="补充回答">
            <TextArea value={custom} onChange={setCustom} rows={2} placeholder="也可以直接输入回答" />
          </Field>
          <p className="ea-attention-context">该问题在你开启下一轮对话前一直有效；提交后会作为一条答复送回会话。</p>
          <div className="ea-control-actions">
            <button
              type="button"
              className="ea-btn ea-btn-primary"
              disabled={submitting || !ready}
              onClick={() => onAnswer(item, [...selected, custom.trim()].filter(Boolean).join('；'))}
            >{submitting ? '提交中…' : '提交回答'}</button>
          </div>
        </>
      )}
    </section>
  )
}

/** Live question in Todo: read-only, with one jump back to its Session. */
function PendingQuestionCard({ sessionId, records }: {
  sessionId: string
  /** Durable mirror of each question, keyed `sessionId:callId`. */
  records: ReadonlyMap<string, Attention>
}): ReactNode {
  const ctx = useDsh() as (QuestionJumpContext & {
    uiSession?: {
      sessionStatus: {
        subscribe: (listener: () => void) => () => void
        getSnapshot: () => Map<string, { pendingInteraction?: { kind: string; callId?: string; questions: Question[] } }>
      }
    }
  }) | undefined
  type Question = { id: string; question: string; header?: string; options?: Array<{ label: string; description?: string }> }
  const uiSession = (ctx?.get?.('uiSession') as {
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
  // The durable mirror is the card for this question: with a record present the
  // live projection would render a second identical card in Todo.
  if (entry.callId !== undefined && records.has(`${entry.sessionId}:${entry.callId}`)) return null
  const open = (): void => { jumpToQuestion(ctx, entry.sessionId, entry.callId) }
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
  const questionRecordIndex = useMemo(() => {
    const index = new Map<string, Attention>()
    for (const item of attention.data ?? []) {
      if (item.kind !== 'decision' || item.sessionId === undefined || item.callId === undefined) continue
      index.set(`${item.sessionId}:${item.callId}`, item)
    }
    return index
  }, [attention.data])

  const answerQuestion = (item: Attention, text: string): void => {
    if (text.trim() === '') return
    void run(`attention-${item.id}`, () => attentionApi.answer(item.id, { answer: text }), {
      onSuccess: (updated) => {
        attention.refresh()
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '已记录，但会话未收到')
        else toast.push('ok', '已回答；Bot 会按这条信息继续')
      },
      onError: message => toast.push('err', message),
    })
  }

  const retryDelivery = (item: Attention) => {
    void run(`deliver-${item.id}`, () => attentionApi.deliver(item.id), {
      onSuccess: (updated) => {
        attention.refresh()
        if (updated.deliveryStatus === 'failed') toast.push('err', updated.deliveryError ?? '仍未送达')
        else toast.push('ok', '已重新送达，主 Bot 会继续处理')
      },
      onError: message => toast.push('err', message),
    })
  }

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
      {questionRecords.map(item => (
        <DurableQuestionCard
          key={item.id}
          item={item}
          onRetry={retryDelivery}
          retrying={pending === `deliver-${item.id}`}
          onAnswer={answerQuestion}
          submitting={pending === `attention-${item.id}`}
        />
      ))}
      {sessionId === undefined ? null : <PendingQuestionCard sessionId={sessionId} records={questionRecordIndex} />}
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
