/** Browser mirror of the @ea/host handoff payload. Keep both sides in step. */

/** Handoff lifecycle stage. */
export type HandoffKind = 'dispatch' | 'accepted' | 'progress' | 'delivered'

/** State of the handed-off work item. */
export type HandoffStatus = 'running' | 'done' | 'failed'

/** One produced artifact. */
export interface HandoffArtifact {
  readonly name: string
  readonly path?: string
  readonly sizeLabel?: string
  readonly note?: string
}

/** One Bot-to-Bot handoff record, as committed by the Host. */
export interface HandoffPayload {
  readonly id: string
  readonly kind: HandoffKind
  readonly fromBotId?: string
  readonly toBotId?: string
  readonly agentName: string
  readonly agentRole?: string
  readonly fromBotName?: string
  readonly title: string
  readonly summary?: string
  readonly status: HandoffStatus
  readonly taskId?: string
  readonly delegationId?: string
  readonly reviewState?: 'pending' | 'accepted' | 'rework' | 'escalated'
  readonly childSessionId?: string
  readonly artifacts?: readonly HandoffArtifact[]
  readonly dispatchedCount?: number
  readonly stepCount?: number
  readonly at?: string
}

/** Committed record type: the plugin-namespaced event name. */
export const HANDOFF_EVENT_TYPE = 'plugin:ea/handoff' as const
