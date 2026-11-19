/**
 * IM binding validation and lifecycle.
 *
 * A binding says which IM chat may touch which EA Session. Project bindings
 * point only at a project lead; Worker task sessions are deliberately not
 * bindable. Worker personal IM is allowed and stays outside project scope.
 * @module @deepseek-ai/dsh-ea-host/im-bindings
 */
import { ImBindingSchema, type ImBinding } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'

/** Stable failures the API and tools can return. */
export class ImBindingError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'ImBindingError'
  }
}

/** Input accepted when creating a binding. */
export interface ImBindingCreate {
  botId: string
  channel: ImBinding['channel']
  imBotId: string
  sessionId: string
  targetId?: string
  conversationKey?: string
  direction?: ImBinding['direction']
  scope?: ImBinding['scope']
  enabled?: boolean
}

/** Validate, create, update, list and remove IM bindings. */
export class ImBindingService {
  private readonly store: EnterpriseStore

  constructor(options: { store: EnterpriseStore }) {
    this.store = options.store
  }

  private validate(botId: string, sessionId: string, scope: ImBinding['scope']): void {
    const bot = this.store.getBot(botId)
    if (bot === undefined) throw new ImBindingError('E_BOT_NOT_FOUND', 'Unknown Bot')
    const link = this.store.getSessionLink(sessionId)
    if (link === undefined) throw new ImBindingError('E_SESSION_NOT_FOUND', 'Unknown Session')
    if (link.botId !== botId) throw new ImBindingError('E_SESSION_BOT', 'Session does not belong to this Bot')
    if (scope === 'project') {
      if (link.kind !== 'lead') throw new ImBindingError('E_PROJECT_SCOPE', 'Project IM can only bind a project lead Session')
      if (link.projectId === undefined) throw new ImBindingError('E_PROJECT_SCOPE', 'Project lead Session has no project')
      return
    }
    if (link.kind !== 'personal') throw new ImBindingError('E_PERSONAL_SCOPE', 'Personal IM can only bind a personal Session')
  }

  private duplicate(botId: string, channel: ImBinding['channel'], conversationKey?: string, exceptId?: string): boolean {
    return this.store.listImBindings().some(binding => {
      if (binding.id === exceptId) return false
      // One EA Bot may bind at most one IM chat per channel. A different Bot
      // can still use the same channel, and different channels stay separate.
      if (binding.botId === botId && binding.channel === channel) return true
      return conversationKey !== undefined
        && conversationKey !== ''
        && binding.channel === channel
        && binding.conversationKey === conversationKey
    })
  }

  /**
   * Create one binding after validating Bot and Session scope.
   * @param input - binding target and channel identity.
   * @returns the stored binding.
   */
  create(input: ImBindingCreate): ImBinding {
    const scope = input.scope ?? 'personal'
    this.validate(input.botId, input.sessionId, scope)
    if (this.duplicate(input.botId, input.channel, input.conversationKey)) {
      throw new ImBindingError('E_BINDING_EXISTS', 'This Bot already has a binding for this channel')
    }
    const now = nowIso()
    return this.store.setImBinding(ImBindingSchema.parse({
      id: makeId('imb'),
      botId: input.botId,
      channel: input.channel,
      imBotId: input.imBotId,
      sessionId: input.sessionId,
      ...(input.targetId === undefined ? {} : { targetId: input.targetId }),
      ...(input.conversationKey === undefined ? {} : { conversationKey: input.conversationKey }),
      direction: input.direction ?? 'both',
      scope,
      enabled: input.enabled ?? true,
      createdAt: now,
      updatedAt: now,
    }))
  }

  /**
   * List bindings visible for one Bot.
   * @param botId - EA Bot id.
   * @returns matching bindings.
   */
  list(botId: string): ImBinding[] {
    return this.store.listImBindings({ botId })
  }

  /**
   * Update a binding while preserving its identity.
   * @param id - binding id.
   * @param patch - mutable fields.
   * @returns the updated binding.
   */
  update(id: string, patch: Partial<Omit<ImBinding, 'id' | 'createdAt' | 'botId'>>): ImBinding {
    const current = this.store.getImBinding(id)
    if (current === undefined) throw new ImBindingError('E_BINDING_NOT_FOUND', 'Unknown IM binding')
    const nextScope = patch.scope ?? current.scope
    const nextSession = patch.sessionId ?? current.sessionId
    this.validate(current.botId, nextSession, nextScope)
    const next = {
      ...current,
      ...patch,
      ...(patch.conversationKey === undefined ? {} : { conversationKey: patch.conversationKey }),
      scope: nextScope,
      sessionId: nextSession,
      updatedAt: nowIso(),
    }
    if (this.duplicate(current.botId, next.channel, next.conversationKey, id)) {
      throw new ImBindingError('E_BINDING_EXISTS', 'This Bot already has a binding for this channel')
    }
    return this.store.setImBinding(next)
  }

  /**
   * Remove a binding.
   * @param id - binding id.
   * @returns whether it existed.
   */
  remove(id: string): boolean {
    return this.store.removeImBinding(id)
  }
}
