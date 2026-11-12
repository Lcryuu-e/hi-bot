/** Bot handoff card rendered inside the native Chat flow. */
import type { ReactNode } from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import { formatRelative, handoffStatusLabel } from './labels.ts';
import type { HandoffTranslate } from './labels.ts';

/** Navigation seams the card needs. */
export interface HandoffCardInjected {
  /** Open the receiving Bot's child Session, when it exists. */
  readonly openSession: (sessionId: string) => void;
  /** Reveal one produced artifact in the right Sidebar preview. */
  readonly openArtifact: (path: string, name: string) => void;
}

/** Complete renderer props for the keyed Chat node. */
export type HandoffCardProps =
  PropsRuntime<'conversation.chat.node', 'ea-handoff'>
  & HandoffCardInjected;

const AVATAR_TONES = ['#2ee59d', '#7b61ff', '#3d8bff', '#f2a63b', '#e05c7a', '#48c7d8'] as const;

/** Stable avatar tone for one bot name, so a Bot keeps its color across cards. */
export function avatarTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 997;
  return AVATAR_TONES[hash % AVATAR_TONES.length] as string;
}

function initials(name: string): string {
  const trimmed = name.trim();
  return trimmed.length === 0 ? '?' : trimmed.slice(0, 1);
}

/** One handoff card: who took over, what it did, and the files it produced. */
const T: HandoffTranslate = (key) => {
  switch (key) {
    case 'running': return '执行中';
    case 'done': return '已交接';
    case 'failed': return '失败';
    case 'dispatched': return '已派发子任务';
    case 'openChild': return '打开执行会话';
    default: return key;
  }
};

export function HandoffCard({ node, openSession, openArtifact }: HandoffCardProps): ReactNode {
  const payload = node.data.payload;
  const tone = avatarTone(payload.agentName);
  return (
    <div className="ea-handoff" data-kind={payload.kind} data-status={payload.status}>
      <div className="ea-handoff-head">
        <span className="ea-handoff-avatar" style={{ background: tone }} aria-hidden="true">{initials(payload.agentName)}</span>
        <span className="ea-handoff-agent">{payload.agentName}</span>
        <span className="ea-handoff-badge">{handoffStatusLabel(payload.status, T)}</span>
        <span className="ea-handoff-time">{formatRelative(payload.at)}</span>
      </div>
      {payload.kind === 'dispatch' ? (
        <p className="ea-handoff-lead">
          已派发 {payload.dispatchedCount ?? 1} 个子任务
        </p>
      ) : null}
      {payload.summary !== undefined && payload.summary !== '' ? (
        <p className="ea-handoff-summary">{payload.summary}</p>
      ) : null}
      {(payload.artifacts ?? []).length > 0 ? (
        <div className="ea-handoff-artifacts">
          {(payload.artifacts ?? []).map((artifact) => (
            <button
              key={`${artifact.name}:${artifact.path ?? ''}`}
              type="button"
              className="ea-handoff-file"
              onClick={() => { if (artifact.path !== undefined) openArtifact(artifact.path, artifact.name); }}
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
      {payload.childSessionId !== undefined ? (
        <button type="button" className="ea-handoff-open" onClick={() => openSession(payload.childSessionId!)}>
          打开执行会话
        </button>
      ) : null}
    </div>
  );
}
