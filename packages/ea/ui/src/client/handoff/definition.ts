/**
 * Bot handoff Conversation Node: folds durable `ea/handoff` session events into
 * one Chat row per handoff, rendered as the 「交接」 card.
 *
 * The Host appends these events on the project lead session when work moves
 * between Bots, so the card appears inline in the otherwise native Chat flow.
 */
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ChatConversationViewNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import { HANDOFF_EVENT_TYPE, type HandoffPayload } from './types.ts'

/** Payload key registered into the keyed Chat renderer table. */
export interface EaHandoffChatData {
  readonly payload: HandoffPayload
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** One Bot-to-Bot handoff card. */
    'ea-handoff': EaHandoffChatData
  }
}

interface HandoffState {
  readonly payload: HandoffPayload
}

/** Read the handoff payload from an untrusted event body. */
function readPayload(data: unknown): HandoffPayload | null {
  if (typeof data !== 'object' || data === null) return null
  const record = data as { payload?: unknown; kind?: unknown; id?: unknown; title?: unknown; agentName?: unknown }
  const candidate = (record.payload ?? record) as Partial<HandoffPayload>
  if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string' || typeof candidate.agentName !== 'string') return null
  if (candidate.kind !== 'dispatch' && candidate.kind !== 'accepted' && candidate.kind !== 'progress' && candidate.kind !== 'delivered') return null
  if (candidate.status !== 'running' && candidate.status !== 'done' && candidate.status !== 'failed') return null
  return candidate as HandoffPayload
}

/** Merge a later handoff event into the folded payload (status wins, artifacts accumulate). */
function mergePayload(current: HandoffPayload, next: HandoffPayload): HandoffPayload {
  const artifacts = [...(current.artifacts ?? [])]
  for (const artifact of next.artifacts ?? []) {
    if (!artifacts.some(existing => existing.name === artifact.name && existing.path === artifact.path)) artifacts.push(artifact)
  }
  return {
    ...current,
    ...next,
    artifacts: artifacts.length > 0 ? artifacts : undefined,
  }
}

/** Handoff Definition for the Chat target. */
export const eaHandoffDefinition: ConversationNodeDefinition<HandoffState> = {
  kind: 'ea-handoff',
  target: 'chat',
  match: (event) => {
    if ((event.type as string) !== HANDOFF_EVENT_TYPE) return null
    const payload = readPayload(event.data)
    if (payload === null) return null
    const id = payload.kind === 'dispatch'
      ? payload.id
      : payload.delegationId === undefined ? payload.id : payload.delegationId + '-dispatch'
    return { id, role: payload.kind === 'dispatch' ? 'start' : 'update' }
  },
  start: (_context, match) => {
    const payload = readPayload(match.event.data)
    if (payload === null) throw new Error('ea-handoff start requires a handoff payload')
    return { payload }
  },
  update: (context, match) => {
    const payload = readPayload(match.event.data)
    if (payload === null) return context.state
    return { payload: mergePayload(context.state.payload, payload) }
  },
  buildViewNode: (context): ChatConversationViewNode | null => {
    const state = context.state
    if (state === undefined) return null
    return {
      key: context.key,
      kind: 'ea-handoff',
      id: context.id,
      target: 'chat',
      anchorSeq: context.start?.event.seq ?? 0,
      location: context.start?.location ?? { kind: 'unresolved' },
      visibility: 'visible',
      groupTree: 'turn',
      data: { payload: state.payload },
    }
  },
}
