/**
 * Durable Bot-to-Bot handoff records.
 *
 * Writes go through `appendPluginRecord`, whose `plugin:` namespace is the
 * supported route for records declared outside the released session schema: the
 * committed event carries `ignorable: true`, so a reader that does not know this
 * record skips it instead of refusing the session, and no persistence catalog
 * entry is needed.
 * @module @deepseek-ai/dsh-ea-host/handoff
 */

import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'

/** Handoff lifecycle stage. */
export type EaHandoffKind = 'dispatch' | 'accepted' | 'progress' | 'delivered'

/** State of the handed-off work item. */
export type EaHandoffStatus = 'running' | 'done' | 'failed'

/** One artifact produced by the receiving Bot. */
export interface EaHandoffArtifact {
  readonly name: string
  readonly path?: string
  readonly sizeLabel?: string
  readonly note?: string
}

/** Payload of one Bot-to-Bot handoff. */
export interface EaHandoffData {
  readonly id: string
  readonly kind: EaHandoffKind
  readonly fromBotId?: string
  readonly toBotId?: string
  /** Display name of the receiving Bot. */
  readonly agentName: string
  /** Optional role label shown beside @name. */
  readonly agentRole?: string
  /** Display name of the dispatching Bot. */
  readonly fromBotName?: string
  readonly title: string
  readonly summary?: string
  readonly status: EaHandoffStatus
  readonly taskId?: string
  readonly delegationId?: string
  readonly reviewState?: 'pending' | 'accepted' | 'rework' | 'escalated'
  readonly childSessionId?: string
  readonly artifacts?: readonly EaHandoffArtifact[]
  readonly dispatchedCount?: number
  readonly stepCount?: number
  readonly at?: string
}

/** Record name under the plugin namespace. */
export const HANDOFF_RECORD = 'plugin:ea/handoff' as const

declare module '@deepseek-ai/dsh-session' {
  interface PluginRecordMap {
    /** One Bot-to-Bot handoff recorded on a project lead Session. */
    'plugin:ea/handoff': EaHandoffData
  }
}

/** Read one committed handoff record, or undefined for any other event. */
export function handoffOf(event: SessionEvent): EaHandoffData | undefined {
  const record = pluginRecordOf(event)
  if (record === undefined || record.type !== HANDOFF_RECORD) return undefined
  const data = record.data as Partial<EaHandoffData>
  if (typeof data.id !== 'string' || typeof data.title !== 'string' || typeof data.agentName !== 'string') return undefined
  if (data.kind !== 'dispatch' && data.kind !== 'accepted' && data.kind !== 'progress' && data.kind !== 'delivered') return undefined
  if (data.status !== 'running' && data.status !== 'done' && data.status !== 'failed') return undefined
  return data as EaHandoffData
}

/** The part of a Session a handoff write needs. */
export interface HandoffSession {
  append?: (type: string, data: unknown) => unknown
}

/**
 * Append one handoff record to a Session.
 *
 * `appendPluginRecord` commits an `ignorable: true` record, so this write is the
 * one the browser reads back: no separate store and no persistence catalog
 * entry.
 * @param session - project lead Session receiving the record.
 * @param data - handoff payload.
 * @returns the committed record's sequence number, or undefined when the
 *   Session cannot take records.
 */
export function appendHandoff(session: HandoffSession, data: EaHandoffData): number | undefined {
  if (session.append === undefined) return undefined
  return appendPluginRecord(session as unknown as Session, HANDOFF_RECORD, data)
}
