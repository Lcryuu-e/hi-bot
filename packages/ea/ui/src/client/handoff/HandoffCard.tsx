/** Bot handoff card rendered inside the native Chat flow. */
import type { ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { formatRelative, handoffStatusLabel } from './labels.ts'
import type { HandoffTranslate } from './labels.ts'

/** Navigation seams the card needs. */
export interface HandoffCardInjected {
  /** Open the receiving Bot's child Session, when it exists. */
  readonly openSession: (sessionId: string) => void
  /** Reveal one produced artifact in the right Sidebar preview. */
  readonly openArtifact: (path: string, name: string) => void
}

/** Complete renderer props for the keyed Chat node. */
export type HandoffCardProps =
  PropsRuntime<'conversation.chat.node', 'ea-handoff'>
  & HandoffCardInjected

const AVATAR_TONES = ['#2ee59d', '#7b61ff', '#3d8bff', '#f2a63b', '#e05c7a', '#48c7d8'] as const

/** Stable avatar tone for one bot name, so a Bot keeps its color across cards. */
export function avatarTone(name: string): string {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 997
  return AVATAR_TONES[hash % AVATAR_TONES.length] as string
}

function initials(name: string): string {
  const trimmed = name.trim()
  return trimmed.length === 0 ? '?' : trimmed.slice(0, 1)
}

/** One handoff card: who took over, what it did, and the files it produced. */
const T: HandoffTranslate = (key) => {
  switch (key) {
    case 'running': return '执行中'
    case 'done': return '已交接'
    case 'failed': return '失败'
    case 'dispatched': return '已派发子任务'
    case 'openChild': return '打开执行会话'
    default: return key
  }
}

function sign(payload: { agentName: string; agentRole?: string }): string {
  return payload.agentRole ? `@${payload.agentName} · ${payload.agentRole}` : `@${payload.agentName}`
}

function cardBadge(payload: { kind: string; status: 'running' | 'done' | 'failed'; dispatchedCount?: number; stepCount?: number }): string {
  if (payload.kind === 'dispatch') {
    const count = payload.dispatchedCount ?? 1
    return payload.stepCount !== undefined && payload.stepCount > 1
      ? `已派发 ${count} 个子任务，共 ${payload.stepCount} 步`
      : `已派发 ${count} 个子任务`
  }
  if (payload.kind === 'accepted') return '已接棒'
  if (payload.status === 'failed') return '失败'
  if (payload.kind === 'delivered') return '已交付'
  return handoffStatusLabel(payload.status, T)
}

export function HandoffCard({ node, openSession, openArtifact }: HandoffCardProps): ReactNode {
  const payload = node.data.payload
  const dispatch = payload.kind === 'dispatch'
  const accepted = payload.kind === 'accepted'
  const headerName = dispatch ? payload.fromBotName ?? '主 Bot' : payload.agentName
  const tone = avatarTone(headerName)
  const open = () => {
    if (payload.childSessionId !== undefined) openSession(payload.childSessionId)
  }
  return (
    <div className="ea-handoff" data-kind={payload.kind} data-status={payload.status}>
      <div className="ea-handoff-head">
        <span className="ea-handoff-avatar" style={{ background: tone }} aria-hidden="true">{initials(headerName)}</span>
        <span className="ea-handoff-agent">{headerName}</span>
        <span className="ea-handoff-badge">{cardBadge(payload)}</span>
        <span className="ea-handoff-time">{formatRelative(payload.at)}</span>
      </div>
      {dispatch ? (
        <div className="ea-handoff-route">
          <span>把「{payload.title}」交给</span>
          <button
            type="button"
            className="ea-handoff-mention"
            onClick={open}
            disabled={payload.childSessionId === undefined}
            aria-label={payload.childSessionId === undefined ? sign(payload) : `打开 ${sign(payload)} 的执行会话`}
          >
            {sign(payload)}
          </button>
          <span>接手</span>
        </div>
      ) : null}
      {!accepted && payload.summary !== undefined && payload.summary !== '' ? (
        <p className="ea-handoff-summary">{payload.summary}</p>
      ) : null}
      {(payload.artifacts ?? []).length > 0 ? (
        <div className="ea-handoff-artifacts">
          {(payload.artifacts ?? []).map(artifact => (
            <button
              key={`${artifact.name}:${artifact.path ?? ''}`}
              type="button"
              className="ea-handoff-file"
              onClick={() => { if (artifact.path !== undefined) openArtifact(artifact.path, artifact.name) }}
              disabled={artifact.path === undefined}
            >
              <span className="ea-handoff-file-icon" aria-hidden="true">▤</span>
              <span className="ea-handoff-file-body">
                <span className="ea-handoff-file-name">{artifact.name}</span>
                <span className="ea-handoff-file-meta">
                  {[artifact.sizeLabel, artifact.note].filter(Boolean).join(' · ')}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {!accepted && payload.childSessionId !== undefined ? (
        <button type="button" className="ea-handoff-open" onClick={() => openSession(payload.childSessionId!)}>
          打开执行会话
        </button>
      ) : null}
    </div>
  )
}
